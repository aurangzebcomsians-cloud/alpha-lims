'use strict';
// Seeds Alpha with a complete, realistic sample dataset (50+ records per main module).
// Usage: node server/seed.js [--reset]
const fs = require('fs');
const path = require('path');
const { db, q, setSetting, DATA_DIR } = require('./db');
const A = require('./auth');
const D = require('./domain');

const RESET = process.argv.includes('--reset');
if (q.get('SELECT 1 FROM users LIMIT 1')) {
  if (!RESET) { console.log('Database already has data. Use --reset to rebuild it.'); process.exit(0); }
  for (const t of ['sessions', 'audit', 'delivery_lines', 'deliveries', 'invoice_lines', 'invoices', 'reports', 'order_items', 'orders', 'confirmation_lines', 'confirmations', 'quotation_lines', 'quotations', 'project_parties', 'contacts', 'projects', 'customers', 'files', 'equipment', 'vehicles', 'services', 'employees', 'users', 'seq', 'settings']) db.exec(`DELETE FROM ${t}`);
  for (const f of fs.readdirSync(path.join(DATA_DIR, 'uploads'))) fs.rmSync(path.join(DATA_DIR, 'uploads', f), { force: true });
}

// ---------- deterministic randomness ----------
let seed = 20261018;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ri = (a, b) => Math.floor(rnd() * (b - a + 1)) + a;
const pick = (arr) => arr[ri(0, arr.length - 1)];
const sample = (arr, n) => { const c = [...arr], out = []; while (out.length < n && c.length) out.push(c.splice(ri(0, c.length - 1), 1)[0]); return out; };
const TODAY = D.today();
const addDays = (iso, n) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
const cap = (iso) => (iso > TODAY ? TODAY : iso);
const ts = (iso, h = 9, m = 0) => `${iso} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
const setCols = (table, id, obj) => D.updateRow(table, id, obj);
const PASSWORD = 'Alpha@2026';

// ---------- users ----------
const mkUser = (username, full_name, role) => {
  const r = q.run('INSERT INTO users(username,pass_hash,full_name,role,email) VALUES(?,?,?,?,?)', username, A.hashPassword(PASSWORD), full_name, role, `${username}@alpha.example`);
  return { id: Number(r.lastInsertRowid), username, full_name, role };
};
const admin = mkUser('demo', 'Demo Administrator', 'admin');
const manager = mkUser('manager.demo', 'Khalid Al-Mutairi', 'manager');
const checker = mkUser('checker.demo', 'Omar Farouq', 'checker');
const engineer = mkUser('engineer.demo', 'Hassan Qureshi', 'engineer');
const finance = mkUser('finance.demo', 'Layla Haddad', 'finance');
mkUser('viewer.demo', 'Read-only Viewer', 'viewer');
const eng2 = mkUser('ahmed.k', 'Ahmed Kamal', 'engineer');
const eng3 = mkUser('sara.m', 'Sara Mansour', 'engineer');
const engineers = [engineer, eng2, eng3];
const checker2 = mkUser('nadia.r', 'Nadia Rahman', 'checker');

setSetting('company_name', 'Alpha Geophysical Services');
setSetting('company_address', 'King Fahd Road, Al Olaya, Riyadh 12211, Kingdom of Saudi Arabia');
setSetting('company_phone', '+966 11 555 0142');
setSetting('company_email', 'info@alpha.example');
setSetting('company_vat', '300012345600003');
setSetting('default_conditions', '1. Prices are in Saudi Riyals and exclude VAT unless stated.\n2. Payment: as per the payment terms above, by bank transfer.\n3. Access to site, permits and a safe working area are the client\'s responsibility.\n4. Standby time caused by the client or site conditions is charged at the daily standby rate.\n5. Results are interpretative; the final report is issued after technical review and approval.');

// ---------- employees ----------
const EMP = [
  ['Khalid', 'Al-Mutairi', 'Eng.', 'Head of Geophysics', 'Office', null], ['Omar', 'Farouq', 'Eng.', 'Senior Geophysicist', 'Office', 1], ['Hassan', 'Qureshi', 'Eng.', 'Geophysicist', 'Site', 2],
  ['Ahmed', 'Kamal', 'Eng.', 'Geophysicist', 'Site', 2], ['Sara', 'Mansour', 'Eng.', 'Geophysicist', 'Office', 2], ['Nadia', 'Rahman', 'Dr.', 'Technical Reviewer', 'Office', 1],
  ['Yusuf', 'Al-Harbi', 'Mr.', 'Survey Party Chief', 'Site', 3], ['Faisal', 'Al-Otaibi', 'Mr.', 'Survey Technician', 'Site', 7], ['Tariq', 'Nasser', 'Mr.', 'Survey Technician', 'Site', 7],
  ['Zaid', 'Abu-Samra', 'Eng.', 'Geophysicist', 'Site', 2], ['Mariam', 'Al-Zahrani', 'Eng.', 'Data Processing Engineer', 'Office', 2], ['Bilal', 'Sheikh', 'Mr.', 'Survey Technician', 'Site', 7],
  ['Layla', 'Haddad', 'Ms.', 'Finance Officer', 'Office', 1], ['Rami', 'Khoury', 'Eng.', 'Quotations Engineer', 'Office', 1],
];
for (const [i, e] of EMP.entries()) D.insertRow('employees', { code: `EMP-${String(i + 1).padStart(3, '0')}`, first_name: e[0], last_name: e[1], title: e[2], email: `${e[0].toLowerCase()}.${e[1].toLowerCase().replace(/[^a-z]/g, '')}@alpha.example`, phone: '05' + ri(10000000, 99999999), department: 'Geophysical', supervisor_id: e[5], staff_type: e[4], certification: i < 7 ? 'CSCS-' + ri(1000, 9999) : null });
q.run("INSERT INTO seq(name,value) VALUES('EMP',14) ON CONFLICT(name) DO UPDATE SET value=14");
const fieldCrew = [3, 4, 7, 8, 9, 10, 12].map((i) => i); // employee ids for performing work (Hassan, Ahmed, Yusuf, Faisal, Tariq, Zaid, Bilal..)
const crew = q.all("SELECT id FROM employees WHERE staff_type='Site' ORDER BY id").map((r) => r.id);

// ---------- service catalogue ----------
const SERVICES = [
  ['ERT', 'ERT for environmental site assessment', 'm', 95, 'Wenner-Schlumberger array, 5 m electrode spacing'], ['ERT', 'ERT for landfill and waste site characterization', 'm', 110, 'Dipole-dipole array'],
  ['ERT', 'ERT for sea water intrusion in coastal areas', 'm', 120, 'Wenner array with long cables'], ['ERT', 'ERT for karst and cavity mapping', 'm', 105, 'Dipole-dipole, 2 m spacing'],
  ['GPR', 'GPR for cavity detection', 'm', 48, '250 MHz shielded antenna'], ['GPR', 'GPR for inspection of railway tracks', 'm', 55, '400 MHz antenna, vehicle mounted'],
  ['GPR', 'GPR for shallow water table', 'm', 45, '100 MHz antenna'], ['GPR', 'GPR for utility mapping and buried services', 'm²', 14, '400 MHz grid survey'],
  ['GPR', 'GPR for inspection of tunnels lining', 'm', 62, '900 MHz antenna'], ['MASW', 'MASW to assess soil conditions for design', 'spread', 1450, '24-channel, 4.5 Hz geophones, Vs30 profile'],
  ['MASW', 'MASW for seismic site classification', 'spread', 1350, 'Active + passive (ReMi) acquisition'], ['SRT', 'Seismic refraction for rippability and bedrock depth', 'm', 38, '24-channel, 5 m geophone spacing'],
  ['SRT', 'Seismic refraction for dam foundation assessment', 'm', 52, '48-channel, 2 m spacing'], ['VES', 'Vertical electrical sounding for groundwater exploration', 'point', 620, 'Schlumberger array, AB/2 up to 300 m'],
  ['IP', 'Induced polarization for mineral exploration', 'm', 135, 'Dipole-dipole IP/resistivity'], ['EM', 'Electromagnetic locator for utility and cable', 'm²', 9, 'Frequency-domain EM'],
  ['EM', 'EM conductivity mapping for salinity', 'm²', 8, 'EM38 style ground conductivity meter'], ['MAG', 'Magnetic survey for UXO and buried metallic objects', 'm²', 11, 'Total-field cesium magnetometer'],
  ['GRAV', 'Microgravity survey for cavity detection', 'station', 280, 'Relative gravimeter, 5 m station spacing'], ['HVSR', 'Microtremor HVSR for bedrock depth estimation', 'point', 540, '3-component broadband seismometer'],
  ['BHL', 'Borehole geophysical logging (gamma, resistivity, SP)', 'hole', 3200, 'Slim-hole logging tool up to 300 m'], ['XHS', 'Cross-hole seismic for dynamic soil parameters', 'hole', 4800, 'Paired boreholes, ASTM D4428'],
  ['SUP', 'Mobilization and demobilization', 'lump sum', 6500, 'Crew, equipment and vehicle'], ['SUP', 'Survey positioning and topographic control (RTK GPS)', 'day', 950, 'RTK GNSS, centimetre accuracy'],
  ['SUP', 'Data processing, interpretation and reporting', 'lump sum', 4200, 'Interpretation by senior geophysicist'], ['SUP', 'Standby time', 'day', 1800, 'Crew and equipment standby'],
];
const SVC = SERVICES.map((s, i) => D.insertRow('services', { code: String(301 + i), short_name: s[0], description: s[1], service_group: s[0], type: 'Service', unit: s[2], price: s[3], department: 'Geophysical', location: 'In-situ', method: s[4], template_type: 'External file', generate_report: s[0] === 'SUP' && !/interpretation/i.test(s[1]) ? 0 : 1, active: 1 }));
const mainSvc = SVC.filter((id, i) => SERVICES[i][0] !== 'SUP');
const svcRow = (id) => q.get('SELECT * FROM services WHERE id=?', id);
const supSvc = { mob: SVC[22], rtk: SVC[23], rep: SVC[24] };

// ---------- customers (50) + contacts ----------
const PRE = [['Al-Noor', 'النور'], ['Gulf Horizon', 'أفق الخليج'], ['Najd', 'نجد'], ['Red Sea', 'البحر الأحمر'], ['Desert Rose', 'وردة الصحراء'], ['Tihama', 'تهامة'], ['Arabian Shield', 'الدرع العربي'], ['Falcon', 'الصقر'], ['Dune', 'الكثبان'], ['Oasis', 'الواحة'],
  ['Meridian', 'ميريديان'], ['Pinnacle', 'القمة'], ['Zenith', 'الذروة'], ['Atlas', 'أطلس'], ['Granite', 'الجرانيت'], ['Basalt', 'البازلت'], ['Sand Crest', 'قمة الرمال'], ['Harbor', 'المرفأ'], ['Summit', 'السمو'], ['Vertex', 'فيرتكس'],
  ['Al-Waha', 'الواحة'], ['Jubail Bay', 'خليج الجبيل'], ['Yanbu Coast', 'ساحل ينبع'], ['Asir Peaks', 'قمم عسير'], ['Hijaz', 'الحجاز'], ['Qassim Green', 'قصيم الخضراء'], ['Al-Rajhan', 'الرجحان'], ['Eastern Star', 'النجم الشرقي'], ['Tabuk Gate', 'بوابة تبوك'], ['Madar', 'مدار'],
  ['Najm', 'نجم'], ['Bayan', 'بيان'], ['Rawabi', 'الروابي'], ['Safwa', 'صفوة'], ['Ibtikar', 'ابتكار'], ['Al-Fahd', 'الفهد'], ['Silk Road', 'طريق الحرير'], ['Sahara', 'الصحراء'], ['Wadi Hanifa', 'وادي حنيفة'], ['Obhur', 'أبحر'],
  ['Khobar Gulf', 'خليج الخبر'], ['Mazaya', 'مزايا'], ['Taqa', 'طاقة'], ['Al-Manar', 'المنار'], ['Horizon Peak', 'قمة الأفق'], ['Delta', 'دلتا'], ['Sky Terra', 'سكاي تيرا'], ['Amwaj', 'أمواج'], ['Nabaa', 'النبع'], ['Alfa Terra', 'ألفا تيرا']];
const SUF = [['Contracting Co.', 'للمقاولات', 'Contractor'], ['Engineering Consultants', 'للاستشارات الهندسية', 'Consultant'], ['Infrastructure Ltd.', 'للبنية التحتية', 'Contractor'], ['Development Company', 'للتطوير', 'Owner'],
  ['Water & Utilities', 'للمياه والمرافق', 'Governmental'], ['Mining Services', 'لخدمات التعدين', 'Private'], ['Energy Holdings', 'القابضة للطاقة', 'Owner'], ['Real Estate Development', 'للتطوير العقاري', 'Owner'], ['Rail Projects Authority', 'لمشاريع السكك', 'Governmental'], ['Construction Group', 'للإنشاءات', 'Contractor']];
const CITIES = [['Riyadh', 'Saudi Arabia', 'Central'], ['Jeddah', 'Saudi Arabia', 'Western'], ['Dammam', 'Saudi Arabia', 'Eastern'], ['Al Khobar', 'Saudi Arabia', 'Eastern'], ['Jubail', 'Saudi Arabia', 'Eastern'], ['Yanbu', 'Saudi Arabia', 'Western'], ['Tabuk', 'Saudi Arabia', 'NEOM / Tabuk'],
  ['NEOM', 'Saudi Arabia', 'NEOM / Tabuk'], ['Abha', 'Saudi Arabia', 'Southern'], ['Madinah', 'Saudi Arabia', 'Western'], ['Buraidah', 'Saudi Arabia', 'Central'], ['Hail', 'Saudi Arabia', 'Northern'], ['Jazan', 'Saudi Arabia', 'Southern'], ['Amman', 'Jordan', 'Northern'], ['Aqaba', 'Jordan', 'Southern'], ['Kuwait City', 'Kuwait', 'Eastern'], ['Dubai', 'UAE', 'Eastern']];
const FIRST = ['Mohammed', 'Abdullah', 'Faisal', 'Saad', 'Nasser', 'Turki', 'Sultan', 'Majed', 'Ibrahim', 'Waleed', 'Rayan', 'Adel', 'Salman', 'Fahad', 'Hamza', 'Yazan', 'Samir', 'Nawaf', 'Talal', 'Ziad', 'Reem', 'Noura', 'Haifa', 'Dalal', 'Maha'];
const LAST = ['Al-Qahtani', 'Al-Dosari', 'Al-Ghamdi', 'Al-Shehri', 'Al-Anazi', 'Al-Subaie', 'Al-Zahrani', 'Al-Harbi', 'Al-Shammari', 'Bin Laden', 'Al-Amri', 'Khoury', 'Haddad', 'Al-Masri', 'Al-Rashid', 'Al-Mansour', 'Al-Faisal', 'Abu Dahab'];
const JOB = ['Project Manager', 'Site Engineer', 'Geotechnical Engineer', 'Procurement Manager', 'Technical Manager', 'Contracts Engineer', 'Senior Project Engineer', 'Quality Manager'];

const customers = [];
for (let i = 0; i < 50; i++) {
  const pre = PRE[i], suf = SUF[i % SUF.length], city = CITIES[i % CITIES.length];
  const hasTax = rnd() < 0.72;
  const name = `${pre[0]} ${suf[0]}`;
  const slug = name.toLowerCase().replace(/[^a-z]+/g, '').slice(0, 14);
  const id = D.saveCustomer(admin, {
    name, arabic_name: `شركة ${pre[1]} ${suf[1]}`, legal_name: `${name} (CR ${ri(1010000000, 1099999999)})`, type: suf[2], potential: i >= 47 ? 1 : 0, location: `${ri(10, 99)} ${pick(['King Abdullah', 'Prince Sultan', 'Olaya', 'Tahlia', 'Industrial City', 'Airport'])} Road`,
    country: city[1], city: city[0], district: pick(['Al Olaya', 'Al Malaz', 'Industrial Area 2', 'Al Rawdah', 'Al Khalidiyah', 'Business District']), street: `${pick(['King Fahd', 'Prince Mohammed', 'Al Amir', 'Industrial'])} St.`,
    post_code: String(ri(11000, 34999)), po_box: String(ri(1000, 9999)), building_no: String(ri(1000, 9999)), terms: pick(D_TERMS()), discount: pick([0, 0, 5, 5, 10]), credit_limit: pick([0, 250000, 500000, 1000000, 2500000]),
    has_identity: hasTax, tax_no: hasTax ? '3' + String(ri(10000000000, 99999999999)) + '0003' : null, reg_no: hasTax ? String(ri(1010000000, 1099999999)) : null, registered: addDays('2025-06-01', ri(0, 140)),
  });
  customers.push(id);
  for (let k = 0; k < 1 + (i % 2); k++) {
    D.saveContact(admin, { customer_id: id, title: pick(['Mr.', 'Eng.', 'Dr.', 'Ms.']), name: `${pick(FIRST)} ${pick(LAST)}`, job_title: pick(JOB), mobile: '5' + ri(10000000, 99999999), email: `${pick(['info', 'projects', 'tenders', 'eng'])}@${slug}.example`, landline: '011' + ri(2000000, 4999999) });
  }
}
function D_TERMS() { return ['Immediate', 'Immediate', '30 days', '30 days', '45 days', '60 days', 'Next to delivery of report', 'Advance payment']; }

// ---------- projects (50) ----------
const SITES = ['Metro corridor extension', 'Solar PV farm', 'Dam foundation investigation', 'Highway bypass', 'Desalination plant site', 'Warehouse cavity survey', 'Water pipeline route', 'Industrial park', 'Residential compound', 'Port expansion', 'Airport runway extension', 'Rail line alignment',
  'Wind farm site', 'Tunnel alignment', 'Hospital campus', 'Mall development', 'Landfill assessment', 'Cement plant quarry', 'Bridge foundations', 'Data centre plot', 'Stadium site', 'Sewage treatment plant', 'Gas pipeline crossing', 'University campus', 'Storage tanks farm'];
const STAGE = ['Concept', 'Tender', 'Design', 'Construction', 'Construction', 'Completed'];
const projects = [];
for (let i = 0; i < 50; i++) {
  const city = CITIES[i % CITIES.length];
  const type = pick(['Infrastructure', 'Building', 'Industrial', 'Water', 'Power', 'Oil', 'Gas', 'Mining', 'Construction', 'Marine']);
  const id = D.saveProject(admin, {
    customer_id: customers[i], name: `${SITES[i % SITES.length]} – ${city[0]}`, arabic_name: null, customer_ref: pick(['TND', 'PO', 'RFQ', 'CNT']) + '-' + ri(1000, 9999), internal_ref: 'INT-' + ri(100, 999), pi_number: 'PI-' + ri(10000, 99999),
    opportunity: i >= 47 ? 1 : 0, location: `${city[0]}, ${city[1]}`, latitude: 18 + rnd() * 10, longitude: 36 + rnd() * 12, region: city[2], department: 'Geophysical', stage: pick(STAGE), project_type: type, size: pick(['Small', 'Medium', 'Medium', 'Large', 'Mega']),
    total_value: ri(2, 400) * 1e6, expected_value: ri(40, 900) * 1e3, expected_days: ri(3, 45), description: 'Geophysical investigation to support design and construction decisions.',
    date_started: addDays('2025-10-15', ri(0, 330)), track_orders: 1, track_quotations: 1, qr_on_reports: 1, accreditation_logo: i % 3 === 0,
    parties: [{ role: 'Owner', customer_id: customers[(i + 7) % 50] }, { role: 'Consultant', customer_id: customers[(i + 13) % 50] }, { role: 'Contractor', customer_id: customers[i] }],
  });
  projects.push(id);
  if (i % 3 === 0) D.saveContact(admin, { project_id: id, title: 'Eng.', name: `${pick(FIRST)} ${pick(LAST)}`, job_title: 'Site Engineer', mobile: '5' + ri(10000000, 99999999), email: `site${i}@project.example` });
}

// ---------- quotations (50) ----------
const CONFIRMED_N = 40;
const quoteIds = [];
const qDate = (i) => addDays('2025-11-01', Math.round(i * 6.6));
const mkLines = (i) => {
  const lines = [];
  const n = ri(2, 4);
  for (const sid of sample(mainSvc, n)) {
    const s = svcRow(sid);
    const base = s.unit === 'lump sum' ? 1 : s.unit === 'spread' ? ri(2, 14) : s.unit === 'point' ? ri(6, 60) : s.unit === 'hole' ? ri(2, 8) : s.unit === 'station' ? ri(40, 220) : s.unit === 'm²' ? ri(2, 40) * 500 : ri(8, 60) * 100;
    lines.push({ service_id: sid, quantity: base, unit_price: Math.round(s.price * (0.9 + rnd() * 0.25) * 100) / 100 });
  }
  const includeMob = rnd() < 0.7;
  if (includeMob) lines.push({ service_id: supSvc.mob, quantity: 1 });
  if (rnd() < 0.5) lines.push({ service_id: supSvc.rep, quantity: 1 });
  if (rnd() < 0.2) lines.push({ service_id: supSvc.rtk, quantity: ri(2, 8), included: rnd() < 0.3 });
  return lines;
};
const setQuoteStamps = (id, date, steps) => {
  const o = { created_at: ts(date, 9, 10) };
  let d0 = date;
  if (steps >= 1) { d0 = cap(addDays(d0, ri(0, 1))); o.submitted_at = ts(d0, 10, 5); }
  if (steps >= 2) { d0 = cap(addDays(d0, ri(0, 1))); o.checked_at = ts(d0, 13, 20); }
  if (steps >= 3) { d0 = cap(addDays(d0, ri(0, 2))); o.approved_at = ts(d0, 11, 45); }
  setCols('quotations', id, o);
  return d0;
};
const QSUBJ = ['Geophysical survey proposal', 'ERT and GPR survey', 'Subsurface investigation', 'Seismic characterization', 'Cavity and void detection', 'Groundwater exploration survey', 'Site classification study'];
const conditions = require('./db').getSetting('default_conditions', '');
for (let i = 0; i < 50; i++) {
  const date = qDate(i);
  const proj = projects[i];
  const contact = q.get('SELECT id FROM contacts WHERE customer_id=? OR project_id=? ORDER BY id LIMIT 1', customers[i], proj)?.id;
  const author = engineers[i % 3];
  const qid = D.saveQuotation(author, {
    project_id: proj, quote_date: date, subject: `${pick(QSUBJ)} – ${q.get('SELECT name FROM projects WHERE id=?', proj).name.split(' – ')[0]}`, signed_by: pick([1, 2, 14]), contact_id: contact, inquiry_via: pick(['Email', 'Email', 'Phone', 'Tender portal']), inquiry_ref: `RFQ-${ri(1000, 9999)}`,
    discount_pct: pick([0, 0, 0, 5, 10]), vat_pct: 15, validity_days: pick([14, 30, 30, 45]), terms: pick(D_TERMS()), payment_method: 'Bank transfer', conditions, lines: mkLines(i),
  });
  quoteIds.push(qid);
  setCols('quotations', qid, { created_at: ts(date, 9, 10), created_by: author.username });
  const status = i < CONFIRMED_N ? 'approved' : i <= 41 ? 'draft' : i <= 43 ? 'checking' : i <= 45 ? 'approval' : i === 46 ? 'declined' : 'approved';
  if (status === 'draft') continue;
  D.quoteAction(author, qid, 'submit');
  let end = setQuoteStamps(qid, date, 1);
  if (status === 'checking') continue;
  if (status === 'declined') {
    D.quoteAction(checker, qid, 'decline', { reason: 'Mobilization looks too low for the remote site and the ERT quantity does not match the RFQ. Please revise.' });
    continue;
  }
  D.quoteAction(i % 2 ? checker : checker2, qid, 'check');
  end = setQuoteStamps(qid, date, 2);
  if (status === 'approval') continue;
  D.quoteAction(manager, qid, 'approve');
  setQuoteStamps(qid, date, 3);
}
// one declined quote that was already fixed and re-submitted earlier in the history, plus a revision flow
const revId = D.reviseQuotation(engineer, quoteIds[48]);
D.saveQuotation(engineer, { discount_pct: 8, lines: q.all('SELECT service_id, service_group, description, method, unit, unit_price, quantity, price_only, included FROM quotation_lines WHERE quotation_id=? ORDER BY sort', revId).map((l, k) => (k === 0 ? { ...l, unit_price: Math.round(l.unit_price * 0.95 * 100) / 100 } : l)) }, revId);
D.quoteAction(engineer, revId, 'submit'); D.quoteAction(checker, revId, 'check'); D.quoteAction(manager, revId, 'approve');
setCols('quotations', revId, { quote_date: '2026-09-29', created_at: ts('2026-09-29', 9), submitted_at: ts('2026-09-29', 10), checked_at: ts('2026-09-30', 9), approved_at: ts('2026-09-30', 15) });

// ---------- confirmations (40 from quotes + 10 direct approved + 1 pending) ----------
const confs = [];
for (let i = 0; i < CONFIRMED_N; i++) {
  const date = cap(addDays(q.get('SELECT approved_at a FROM quotations WHERE id=?', quoteIds[i]).a.slice(0, 10), ri(3, 14)));
  const cid = D.createConfirmation(engineers[i % 3], { quotation_id: quoteIds[i], conf_date: date, po_number: `PO-${ri(40000, 99999)}`, email_ref: rnd() < 0.5 ? `Email ${date}` : null, contract_no: rnd() < 0.4 ? `CNT-${ri(100, 999)}` : null });
  setCols('confirmations', cid, { created_at: ts(date, 14) });
  confs.push({ id: cid, date });
}
const DIRECT_DATES = ['2026-06-04', '2026-06-18', '2026-07-02', '2026-07-15', '2026-07-29', '2026-08-10', '2026-08-24', '2026-09-03', '2026-09-14', '2026-09-26'];
for (let k = 0; k < 10; k++) {
  const date = DIRECT_DATES[k];
  const lines = sample(mainSvc, ri(2, 3)).map((sid) => { const s = svcRow(sid); return { service_id: sid, quantity: s.unit === 'm' ? ri(3, 15) * 100 : s.unit === 'm²' ? ri(4, 20) * 250 : ri(2, 12), unit_price: s.price }; });
  const cid = D.createConfirmation(engineers[k % 3], { kind: 'direct', project_id: projects[40 + k], conf_date: date, subject: 'Direct order – ' + pick(['GPR', 'ERT', 'MASW', 'EM locator']) + ' survey', authorization: pick(['Cash payment', 'Email approval', 'Verbal approval']), receipt_no: 'RCPT-' + ri(1000, 9999), lines });
  setCols('confirmations', cid, { created_at: ts(date, 15) });
  confs.push({ id: cid, date });
}
// pending contract review: the part-confirmed quote
{
  const ql = q.all('SELECT * FROM quotation_lines WHERE quotation_id=? ORDER BY sort', quoteIds[49]);
  const cid = D.createConfirmation(engineer, { quotation_id: quoteIds[49], conf_date: '2026-10-12', po_number: 'PO-77123', lines: ql.slice(0, Math.max(1, ql.length - 1)).map((l) => ({ quotation_line_id: l.id, quantity: l.quantity })) });
  setCols('confirmations', cid, { created_at: ts('2026-10-12', 11) });
}
confs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
for (const c of confs) {
  D.confirmationAction(manager, c.id, 'approve');
  setCols('confirmations', c.id, { approved_at: ts(cap(addDays(c.date, 1)), 10, 30) });
}

// ---------- orders, activities, reports ----------
const SUMMARY = {
  ERT: (q) => `2D resistivity sections were acquired along ${q} m of survey line. Resistivity ranges from ${ri(2, 20)} to ${ri(800, 4500)} ohm-m. A low-resistivity zone (${ri(3, 25)} ohm-m) at ${ri(4, 14)}-${ri(16, 30)} m depth is interpreted as saturated or clay-rich material. High-resistivity bodies are interpreted as competent limestone / sandstone bedrock.`,
  GPR: (q) => `GPR profiles were collected along ${q} units. Clear reflectors were mapped at ${ri(5, 20) / 10} m and ${ri(20, 60) / 10} m depth. ${ri(1, 6)} anomalies with hyperbolic signatures and signal attenuation are interpreted as possible shallow voids / buried services and are marked on the attached plan.`,
  MASW: () => `Shear-wave velocity profiles were derived from MASW dispersion curves. Vs30 values range between ${ri(260, 480)} and ${ri(520, 900)} m/s, corresponding to site class ${pick(['C', 'C', 'B'])} (very dense soil / soft rock) per the applicable code.`,
  SRT: () => `P-wave refraction tomography shows a three-layer model: dry overburden (${ri(300, 700)} m/s, ${ri(1, 3)} m), weathered rock (${ri(1100, 1800)} m/s) and competent bedrock (${ri(2400, 4200)} m/s) at ${ri(5, 18)} m depth. Rippability: easy to moderate in the upper layers.`,
  VES: () => `Vertical electrical soundings indicate a ${pick(['two', 'three', 'four'])}-layer geoelectric model. The most prospective aquifer zone lies at ${ri(25, 120)} m with resistivity ${ri(15, 90)} ohm-m. Recommended drilling depth: ${ri(90, 220)} m.`,
  DEFAULT: () => `Survey completed according to the agreed scope. Data quality was good with ${ri(92, 99)}% of readings accepted after QA/QC. Interpreted results, anomaly maps and recommendations are provided in the attached report.`,
};
const summaryFor = (grp, qtyN) => (SUMMARY[grp] || SUMMARY.DEFAULT)(Math.round(qtyN));

const orders = [];
const confRows = q.all("SELECT id, conf_date FROM confirmations WHERE status='approved' ORDER BY conf_date, id");
confRows.forEach((c, oi) => {
  const proj = q.get('SELECT project_id FROM confirmations WHERE id=?', c.id).project_id;
  const cr = engineers[oi % 3];
  const odate = cap(addDays(c.conf_date, ri(1, 3)));
  const oid = D.createOrder(cr, { project_id: proj, order_date: odate, remarks: oi % 5 === 0 ? 'Client requested weekend mobilization.' : null });
  setCols('orders', oid, { created_at: ts(odate, 9, 30) });
  const lines = q.all('SELECT * FROM confirmation_lines WHERE confirmation_id=? ORDER BY id', c.id);
  const itemIds = [];
  for (const l of lines) {
    const total = l.open_qty || l.quantity == null ? ri(1, 3) : l.quantity;
    if (total === 0) continue;
    const splitInTwo = total >= 400 && rnd() < 0.2;
    const parts = splitInTwo ? [Math.round(total / 2), total - Math.round(total / 2)] : [total];
    for (const part of parts) {
      const s0 = cap(addDays(odate, ri(3, 12)));
      itemIds.push(...D.addOrderItems(cr, oid, [{ confirmation_line_id: l.id, quantity: part, sched_start: addDays(odate, ri(3, 12)), sched_end: addDays(odate, ri(13, 20)), expected_report: addDays(odate, ri(21, 32)), performed_by: pick(crew) }]));
    }
  }
  orders.push({ oid, oi, odate, itemIds, cr });
});

const stageOf = (oi) => (oi < 22 ? 'full' : oi < 32 ? 'approved' : oi < 38 ? 'reports' : oi < 44 ? 'partial' : 'open');
const REPORT_CYCLE = ['created', 'submitted', 'checked', 'declined', 'created', 'submitted', 'checked', 'approved'];
const invoicePlan = []; // order ids that will be invoiced
let rc = 0;
for (const o of orders) {
  const stage = stageOf(o.oi);
  o.items = [];
  o.itemIds.forEach((iid, k) => {
    const it = q.get('SELECT * FROM order_items WHERE id=?', iid);
    const performedBy = it.performed_by || pick(crew);
    const doneThis = stage === 'open' ? false : stage === 'partial' ? k % 2 === 0 : true;
    if (!doneThis) { D.updateOrderItem(o.cr, iid, { sched_start: it.sched_start, sched_end: it.sched_end }); o.items.push({ iid, done: false }); return; }
    const aStart = cap(addDays(o.odate, ri(4, 12)));
    const aEnd = cap(addDays(aStart, ri(0, 3)));
    const aq = Math.round(it.quantity * (rnd() < 0.25 ? 0.9 + rnd() * 0.1 : 1) * 100) / 100;
    D.updateOrderItem(o.cr, iid, { actual_start: aStart, actual_end: aEnd, actual_qty: aq || it.quantity, performed_by: performedBy });
    const svc = q.get('SELECT generate_report FROM services WHERE id=?', it.service_id);
    const needsReport = stage !== 'partial' && (!svc || svc.generate_report);
    const rec = { iid, done: true, aEnd, report: null };
    if (needsReport) {
      const rdate = cap(addDays(aEnd, ri(4, 12)));
      const rid = D.createReport(o.cr, iid, { report_date: rdate, title: `Geophysical report – ${it.description}`, summary: summaryFor(it.service_group, aq) });
      setCols('reports', rid, { created_at: ts(rdate, 9, 15) });
      const target = stage === 'reports' ? REPORT_CYCLE[rc++ % REPORT_CYCLE.length] : 'approved';
      let rd = rdate;
      const stampTo = (n) => {
        const o2 = {};
        if (n >= 1) { rd = cap(addDays(rd, ri(0, 1))); o2.submitted_at = ts(rd, 10, 40); o2.submitted_by = o.cr.username; }
        if (n >= 2) { rd = cap(addDays(rd, ri(0, 2))); o2.checked_at = ts(rd, 12, 10); }
        if (n >= 3) { rd = cap(addDays(rd, ri(0, 2))); o2.approved_at = ts(rd, 15, 5); }
        setCols('reports', rid, o2);
      };
      if (target !== 'created') D.reportAction(o.cr, rid, 'submit');
      if (target === 'submitted') stampTo(1);
      if (target === 'declined') { D.reportAction(checker, rid, 'decline', { reason: 'Interpretation section is missing the depth-to-bedrock table. Please complete and resubmit.' }); stampTo(1); }
      if (target === 'checked' || target === 'approved') { D.reportAction(checker2, rid, 'check'); stampTo(2); }
      if (target === 'approved') { D.reportAction(manager, rid, 'approve'); stampTo(3); }
      rec.report = { rid, target, rd };
    }
    o.items.push(rec);
  });
}

// activity files
const fileCats = [['customer', 'CR'], ['customer', 'VAT Cert'], ['project', 'Specification'], ['project', 'Drawing']];
let fileN = 0;
const addFile = (entity, id, name, category, text) => {
  const stored = require('crypto').randomBytes(16).toString('hex');
  fs.writeFileSync(path.join(DATA_DIR, 'uploads', stored), text);
  q.run('INSERT INTO files(entity,entity_id,name,category,mime,size,stored,uploaded_by) VALUES(?,?,?,?,?,?,?,?)', entity, id, name, category, 'text/plain', Buffer.byteLength(text), stored, 'engineer.demo');
  fileN++;
};
for (let i = 0; i < 6; i++) {
  addFile('customer', customers[i], 'Commercial Registration.txt', 'CR', `Sample commercial registration document for customer #${customers[i]}.\n`);
  addFile('project', projects[i], 'Project specification.txt', 'Specification', `Sample project specification for project #${projects[i]}.\nScope: geophysical investigation.\n`);
}
for (const o of orders.slice(0, 8)) for (const it of o.items) if (it.report) addFile('report', it.report.rid, 'Combined report (draft).txt', 'Report', `Combined geophysical report for ${q.get('SELECT number FROM reports WHERE id=?', it.report.rid).number}.\nRaw data, processing notes and interpretation attached.\n`);

// ---------- invoices (50): first 32 orders; the first 18 are split in two ----------
let invCount = 0;
const finishInvoice = (inv, level, date) => {
  setCols('invoices', inv, { created_at: ts(date, 11) });
  if (level === 'draft') return;
  D.invoiceAction(finance, inv, 'approve');
  setCols('invoices', inv, { approved_at: ts(cap(addDays(date, 1)), 14, 20) });
  const c = q.get('SELECT c.has_identity, c.tax_no FROM invoices v JOIN projects p ON p.id=v.project_id JOIN customers c ON c.id=p.customer_id WHERE v.id=?', inv);
  if (level === 'tax' && c.has_identity && c.tax_no) { D.invoiceAction(finance, inv, 'tax'); setCols('invoices', inv, { tax_invoice_at: ts(cap(addDays(date, 1)), 15) }); }
};
for (const o of orders.slice(0, 32)) {
  const doneItems = o.items.filter((x) => x.done).map((x) => x.iid);
  if (!doneItems.length) continue;
  const proj = q.get('SELECT project_id FROM orders WHERE id=?', o.oid).project_id;
  const lastEnd = o.items.filter((x) => x.done).map((x) => x.aEnd).sort().pop();
  const date = cap(addDays(lastEnd, ri(3, 15)));
  const groups = o.oi < 18 && doneItems.length > 1 ? [doneItems.slice(0, Math.ceil(doneItems.length / 2)), doneItems.slice(Math.ceil(doneItems.length / 2))] : [doneItems];
  groups.forEach((g, gi) => {
    const d2 = cap(addDays(date, gi * ri(5, 20)));
    const contact = q.get('SELECT id FROM contacts WHERE project_id=? OR customer_id=(SELECT customer_id FROM projects WHERE id=?) LIMIT 1', proj, proj)?.id;
    const inv = D.createInvoice(o.cr, { project_id: proj, inv_date: d2, contact_id: contact });
    D.addInvoiceItems(o.cr, inv, g);
    const level = o.oi < 10 ? 'tax' : o.oi < 24 ? 'approved' : o.oi < 28 ? 'draft' : 'approved';
    finishInvoice(inv, level, d2);
    invCount++;
  });
}

// ---------- deliveries (30) ----------
let delCount = 0;
for (const o of orders.slice(0, 22)) {
  const reps = o.items.filter((x) => x.report).map((x) => x.report);
  if (!reps.length) continue;
  const proj = q.get('SELECT project_id FROM orders WHERE id=?', o.oid).project_id;
  const last = reps.map((r) => r.rd).sort().pop();
  const groups = o.oi < 8 && reps.length > 1 ? [reps.slice(0, 1), reps.slice(1)] : [reps];
  groups.forEach((g, gi) => {
    const date = cap(addDays(last, 1 + gi * 3));
    const contact = q.get('SELECT id, name FROM contacts WHERE project_id=? OR customer_id=(SELECT customer_id FROM projects WHERE id=?) LIMIT 1', proj, proj);
    const did = D.createDelivery(o.cr, { project_id: proj, delivery_date: date, contact_id: contact?.id, delivered_by: pick(crew), received_by: contact?.name || 'Client representative', method: pick(['Email', 'By hand', 'Courier', 'Client portal']), date_received: date });
    D.addDeliveryReports(o.cr, did, g.map((r) => r.rid));
    D.deliveryAction(o.cr, did, 'pdf');
    setCols('deliveries', did, { created_at: ts(date, 10) });
    if (o.oi < 18) { D.deliveryAction(manager, did, 'approve'); setCols('deliveries', did, { approved_at: ts(cap(addDays(date, 2)), 16) }); }
    delCount++;
  });
}

// ---------- equipment (20) ----------
const EQ = [
  ['Resistivity meter 10-channel', 'ResiScan R10', 'TerraSense', 12], ['Resistivity meter 4-channel', 'ResiScan R4', 'TerraSense', 12], ['Multi-electrode cable set 120 m', 'MEC-120', 'TerraSense', 24], ['Seismograph 24-channel', 'GeoSonic S24', 'GeoSonic', 12],
  ['Seismograph 48-channel', 'GeoSonic S48', 'GeoSonic', 12], ['Geophone set 4.5 Hz (24)', 'GP-45', 'GeoSonic', 24], ['GPR control unit', 'RadarPro 4', 'Vertex Surveying', 12], ['GPR antenna 250 MHz', 'RP-250', 'Vertex Surveying', 12],
  ['GPR antenna 400 MHz', 'RP-400', 'Vertex Surveying', 12], ['GPR antenna 100 MHz', 'RP-100', 'Vertex Surveying', 12], ['Cesium magnetometer', 'Mag-C1', 'Magnus Instruments', 12], ['Proton magnetometer', 'Mag-P2', 'Magnus Instruments', 12],
  ['EM utility locator', 'EML-300', 'Magnus Instruments', 6], ['Ground conductivity meter', 'EMC-38', 'Magnus Instruments', 12], ['Relative gravimeter', 'GR-5', 'TerraSense', 12], ['3-component seismometer', 'BB-3C', 'GeoSonic', 12],
  ['RTK GNSS rover', 'GNSS-R9', 'Vertex Surveying', 12], ['RTK GNSS base station', 'GNSS-B9', 'Vertex Surveying', 12], ['Borehole logging winch & probe', 'BHL-300', 'TerraSense', 12], ['Rugged field laptop', 'FX-15', 'Vertex Surveying', 24],
];
EQ.forEach((e, i) => {
  const last = addDays(TODAY, -ri(10, 400));
  D.saveEquipment(admin, { description: e[0], model: e[1], manufacturer: e[2], serial_no: 'SN' + ri(100000, 999999), alt_id: `GEO-${String(i + 1).padStart(3, '0')}`, custodian: pick(crew), location: pick(['Main store, Riyadh', 'Site vehicle 2', 'Site vehicle 1', 'Calibration lab']), status: i === 11 ? 'Under repair' : 'Active', supplier: e[2], purchase_date: addDays(last, -ri(200, 900)), purchase_price: ri(8, 190) * 1000, in_service_date: addDays(last, -ri(100, 150)),
    cal_method: 'ISO/IEC 17025 accredited lab, ' + pick(['ASTM D6429', 'ASTM D6431', 'ASTM D5777', 'Manufacturer procedure']), last_cal: last, cal_freq_months: e[3], cal_cert_no: 'CAL-' + ri(20000, 29999), cal_status: 'Calibrated', last_maint: addDays(last, ri(10, 60)), maint_freq_months: 6 });
});
// ---------- vehicles (8) ----------
const VEH = [['Toyota Hilux 4x4', 'Pickup', 'Toyota', 'White', 2023], ['Toyota Land Cruiser', 'Car', 'Toyota', 'White', 2022], ['Nissan Patrol', 'Car', 'Nissan', 'Black', 2021], ['Isuzu NPR Crew Truck', 'Truck', 'Isuzu', 'White', 2022],
  ['Ford Transit Van', 'Van', 'Ford', 'Silver', 2023], ['Toyota Hilux Double Cab', 'Pickup', 'Toyota', 'Beige', 2020], ['Mitsubishi L200', 'Pickup', 'Mitsubishi', 'White', 2024], ['Hyundai H1 Crew Van', 'Van', 'Hyundai', 'White', 2021]];
VEH.forEach((v, i) => D.saveVehicle(admin, { name: v[0], grp: 'Geophysical', vtype: v[1], manufacturer: v[2], color: v[3], year: v[4], plate_no: `${pick(['ABC', 'RKD', 'JXN', 'TLM'])} ${ri(1000, 9999)}`, license_no: 'LIC' + ri(100000, 999999), license_expiry: addDays(TODAY, ri(-20, 360)), insurance_company: pick(['Tawuniya', 'Bupa Arabia', 'Medgulf', 'Walaa']), insurance_no: 'INS' + ri(100000, 999999), insurance_expiry: addDays(TODAY, ri(-15, 330)), driver: pick(crew), odometer: ri(8000, 160000), fuel_type: i === 3 ? 'Diesel' : pick(['Petrol 91', 'Petrol 95', 'Diesel']), status: 'Active', rented: i >= 6 ? 1 : 0, monthly_rent: i >= 6 ? 3200 : null }));

const n = (t) => q.get(`SELECT COUNT(*) c FROM ${t}`).c;
console.log(`Seeded: customers ${n('customers')}, projects ${n('projects')}, quotations ${n('quotations')}, confirmations ${n('confirmations')}, orders ${n('orders')}, activities ${n('order_items')}, reports ${n('reports')}, invoices ${n('invoices')}, deliveries ${n('deliveries')}, equipment ${n('equipment')}, vehicles ${n('vehicles')}, employees ${n('employees')}, services ${n('services')}, files ${fileN}`);
console.log(`Login: demo / ${PASSWORD}`);
require('./seed2');
