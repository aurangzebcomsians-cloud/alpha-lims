// Front office checks (customers, contacts, projects with 8 tabs, file manager + zip). Run against a throwaway instance:
//   ALPHA_DATA=/tmp/alpha-a node server/seed.js && ALPHA_DATA=/tmp/alpha-a PORT=4411 node server/index.js &
//   BASE=http://localhost:4411 node test/e2e-a.js
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:4411';
const cookies = {};
let pass = 0, fail = 0;
const call = async (u, m, p, b) => { const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha', cookie: cookies[u] || '' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookies[u] = sc.split(';')[0]; let j = null; try { j = await r.json(); } catch (_) {} return { s: r.status, j }; };
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const sendFile = async (u, p, fields, files) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.append(k, v); for (const [n, content, type] of files) fd.append('file', new Blob([content], { type: type || 'text/plain' }), n); const r = await fetch(BASE + p, { method: 'POST', headers: { 'X-Requested-With': 'alpha', cookie: cookies[u] }, body: fd }); let j = null; try { j = await r.json(); } catch (_) {} return { s: r.status, j }; };
const getBin = async (u, p) => { const r = await fetch(BASE + p, { headers: { cookie: cookies[u] } }); return { s: r.status, type: r.headers.get('content-type'), disp: r.headers.get('content-disposition'), buf: Buffer.from(await r.arrayBuffer()) }; };

(async () => {
  for (const u of ['demo', 'engineer.demo', 'viewer.demo', 'manager.demo']) await call(u, 'POST', '/api/login', { username: u, password: 'Alpha@2026' });

  // ---------- customers ----------
  const list = (await call('demo', 'GET', '/api/customers')).j;
  ok(list.length >= 40 && 'balance' in list[0] && 'quote_count' in list[0] && 'file_count' in list[0] && 'identity_type' in list[0], 'customer list has balance, counts and new fields');
  ok(list.some((c) => c.balance > 0), 'some customer owes a balance');
  ok((await call('demo', 'POST', '/api/customers', { name: 'Bad disc', discount: 150 })).s === 400, 'discount above 100 rejected');
  ok((await call('demo', 'POST', '/api/customers', { name: 'Bad credit', credit_limit: -5 })).s === 400, 'negative credit limit rejected');
  ok((await call('viewer.demo', 'POST', '/api/customers', { name: 'Nope' })).s === 403, 'viewer cannot create customers');
  const cu = await call('engineer.demo', 'POST', '/api/customers', { name: 'A-test Customer Co.', arabic_name: 'شركة', type: 'Owner', potential: true, legacy_no: 'L1', legacy_no2: 'L2', account_no: 'ACC-1', has_identity: true, identity_type: 'CRN', tax_no: '3000000000', reg_no: '1010', district: 'Olaya', street: 'King Fahd', post_code: '12211', building_no: '12', website: 'a.example', notes: 'n', terms: '30 days', discount: 5, credit_limit: 1000, is_cash: false });
  ok(cu.s === 200 && cu.j.id, 'create customer with extended fields');
  const cd = (await call('demo', 'GET', '/api/customers/' + cu.j.id)).j;
  ok(cd.legacy_no2 === 'L2' && cd.account_no === 'ACC-1' && cd.identity_type === 'CRN' && cd.website === 'a.example' && cd.potential === 1 && /^ALP-C-/.test(cd.code), 'extended customer fields persisted');
  ok(cd.summary && cd.summary.projects === 0 && Array.isArray(cd.quotations) && Array.isArray(cd.orders) && Array.isArray(cd.invoices) && cd.file_count === 0, 'customer detail has summary and document lists');
  ok((await call('engineer.demo', 'PUT', '/api/customers/' + cu.j.id, { account_no: 'ACC-2', identity_type: 'VAT' })).s === 200 && (await call('demo', 'GET', '/api/customers/' + cu.j.id)).j.identity_type === 'VAT', 'customer update writes extended columns');
  ok((await call('demo', 'GET', '/api/customers/999999')).s === 404, 'unknown customer is 404');

  // ---------- contacts ----------
  const k1 = await call('engineer.demo', 'POST', '/api/contacts', { customer_id: cu.j.id, title: 'Eng.', name: 'Sami', job_title: 'Project manager', mobile: '0 55-123 4567', email: 'sami@a.example', landline: '011 222 3333', fax: '011 222 3334', po_box: '123', alt_phone: '0566000000', account_no: 'CA-1' });
  ok(k1.s === 200, 'create contact');
  const kc = (await call('demo', 'GET', '/api/contacts?customer_id=' + cu.j.id)).j[0];
  ok(kc.mobile === '551234567' && kc.po_box === '123' && kc.account_no === 'CA-1' && kc.landline === '0112223333', 'mobile loses leading zero and spaces; new contact fields stored');
  ok((await call('engineer.demo', 'POST', '/api/contacts', { customer_id: cu.j.id, name: 'X', email: 'not-an-email' })).s === 400, 'invalid email rejected');
  ok((await call('engineer.demo', 'POST', '/api/contacts', { customer_id: cu.j.id, name: 'X', mobile: 'abc' })).s === 400, 'non numeric mobile rejected');
  ok((await call('engineer.demo', 'POST', '/api/contacts', { name: 'Orphan' })).s === 400, 'contact needs a customer or project');
  ok((await call('engineer.demo', 'PUT', '/api/contacts/' + kc.id, { name: '' })).s === 400, 'contact name cannot be emptied');
  ok((await call('engineer.demo', 'PUT', '/api/contacts/' + kc.id, { job_title: 'Director' })).s === 200 && (await call('demo', 'GET', '/api/contacts?customer_id=' + cu.j.id)).j[0].job_title === 'Director', 'contact update');
  const all = (await call('demo', 'GET', '/api/contacts-all')).j;
  ok(all.length > 50 && 'customer_code' in all[0] && 'project_code' in all[0] && 'po_box' in all[0], 'contacts register has codes and new columns');
  const used = (await call('demo', 'GET', '/api/quotations')).j.find((x) => x.contact_id);
  if (used) ok((await call('demo', 'DELETE', '/api/contacts/' + used.contact_id)).s === 400, 'a contact used on a quotation cannot be deleted');
  ok((await call('viewer.demo', 'DELETE', '/api/contacts/' + kc.id)).s === 403, 'viewer cannot delete contacts');

  // ---------- projects ----------
  const pl = (await call('demo', 'GET', '/api/projects')).j;
  ok(pl.length >= 50 && 'owner_name' in pl[0] && 'customer_type' in pl[0] && 'bi_no' in pl[0] && 'contact_count' in pl[0] && 'state' in pl[0] && 'progress' in pl[0], 'project list has new columns and status');
  ok(pl.some((p) => p.owner_name), 'project list shows owner names');
  const svc = (await call('demo', 'GET', '/api/services')).j[0];
  const owner = list.find((c) => c.type === 'Owner' && c.id !== cu.j.id);
  const pr = await call('engineer.demo', 'POST', '/api/projects', {
    name: 'A-test project', arabic_name: 'مشروع', customer_id: cu.j.id, opportunity: true, bi_no: '445566', customer_ref: 'T-1', latitude: 24.7136, longitude: 46.6753, location: 'Riyadh', arabic_location: 'الرياض', region: 'Central', department: 'Geophysical',
    discount: 7.5, date_started: '2026-01-01', int_account: 'GPH-OPS', origin_location: 'Laboratory', stage: 'Construction', project_type: 'Gas', size: 'Large', major_client: 'ARAMCO', site_laboratory: true, portal_enabled: true, charity: false,
    parties: [{ role: 'Owner', customer_id: owner.id }, { role: 'Consultant', customer_id: owner.id }],
    unbillable: [{ service_id: svc.id }], specs: [{ standard: 'ASTM D6432', applies_to: 'GPR', requirement: 'Antenna 100 MHz', mandatory: true }, { standard: '' }],
    templates: [{ kind: 'Report', template: 'Compact', language: 'Arabic' }], report_rules: { header_text: 'HDR', footer_text: 'FTR', stamp: 'Approved stamp', language: 'Bilingual', paper: 'A4', include_photos: true, client_signature: true },
    portal: [{ party: 'Customer', customer_id: cu.j.id, name: 'Portal One', email: 'p1@a.example', access: 'View & download', active: true }, { party: 'Owner', name: 'Portal Two', email: 'p2@a.example', active: false }],
    contacts_new: [{ title: 'Mr.', name: 'Site Lead', mobile: '0500000001', email: 'site@a.example' }],
  });
  ok(pr.s === 200 && pr.j.id, 'create project with all eight tabs');
  const pd = (await call('demo', 'GET', '/api/projects/' + pr.j.id)).j;
  ok(pd.bi_no === '445566' && pd.discount === 7.5 && pd.origin_location === 'Laboratory' && pd.site_laboratory === 1 && pd.portal_enabled === 1 && pd.major_client === 'ARAMCO' && pd.date_registered, 'main/settings fields persisted');
  ok(pd.parties.length === 2 && pd.parties[0].customer_type, 'parties persisted with customer type');
  ok(pd.unbillable.length === 1 && pd.unbillable[0].service_id === svc.id && pd.unbillable[0].description, 'unbillable services persisted');
  ok(pd.specs.length === 1 && pd.specs[0].standard === 'ASTM D6432' && pd.specs[0].mandatory === 1, 'specifications persisted (blank rows dropped)');
  ok(pd.templates.length === 1 && pd.templates[0].template === 'Compact', 'templates persisted');
  ok(pd.report_rules.header_text === 'HDR' && pd.report_rules.stamp === 'Approved stamp' && pd.report_rules.client_signature === 1, 'report rules persisted');
  ok(pd.portal.length === 2 && pd.portal[0].active === 1 && pd.portal[1].active === 0, 'portal accounts persisted with on/off');
  ok(pd.contacts.length === 1 && pd.contacts[0].mobile === '500000001' && pd.contacts[0].project_id === pr.j.id, 'project contact created with the project');
  ok(pd.distance_m === 0 && pd.drive_minutes >= 1, 'distance stored when coordinates are saved');
  const cd2 = await call('demo', 'POST', '/api/projects/calc-distance', { latitude: 21.5433, longitude: 39.1728 });
  ok(cd2.s === 200 && cd2.j.distance_m > 800000 && cd2.j.distance_m < 1000000 && cd2.j.drive_minutes > 600, 'Jeddah is about 850 km from the Riyadh lab');
  ok((await call('demo', 'POST', '/api/projects/calc-distance', { latitude: 21.5 })).s === 400, 'calc distance needs both coordinates');
  ok((await call('demo', 'POST', '/api/projects/calc-distance', { latitude: 95, longitude: 10 })).s === 400, 'latitude range checked');
  ok((await call('engineer.demo', 'PUT', '/api/projects/' + pr.j.id, { latitude: 21.5433, longitude: 39.1728, distance_m: null })).s === 200 && (await call('demo', 'GET', '/api/projects/' + pr.j.id)).j.distance_m > 800000, 'changing coordinates recalculates the distance');
  ok((await call('engineer.demo', 'PUT', '/api/projects/' + pr.j.id, { unbillable: [], specs: [], portal: [{ party: 'Customer', name: 'Only', email: 'o@a.example' }] })).s === 200, 'update replaces sub-lists');
  const pd2 = (await call('demo', 'GET', '/api/projects/' + pr.j.id)).j;
  ok(pd2.unbillable.length === 0 && pd2.specs.length === 0 && pd2.portal.length === 1 && pd2.templates.length === 1 && pd2.parties.length === 2, 'untouched lists survive a partial update');
  ok((await call('engineer.demo', 'PUT', '/api/projects/' + pr.j.id, { portal: [{ name: 'Bad', email: 'nope' }] })).s === 400, 'portal email validated');
  ok((await call('engineer.demo', 'POST', '/api/projects', { name: 'Cash p', customer_id: cu.j.id, is_cash: true })).s === 400, 'cash project needs the cash customer name');
  ok((await call('engineer.demo', 'POST', '/api/projects', { name: 'One coord', customer_id: cu.j.id, latitude: 20 })).s === 400, 'one coordinate alone is rejected');
  ok((await call('engineer.demo', 'POST', '/api/projects', { name: 'Disc', customer_id: cu.j.id, discount: 101 })).s === 400, 'project discount range checked');
  ok((await call('engineer.demo', 'PUT', '/api/projects/' + pr.j.id, { int_project: pr.j.id })).s === 400, 'project cannot be its own internal project');
  const cash = await call('engineer.demo', 'POST', '/api/projects', { name: 'Cash ok', customer_id: cu.j.id, is_cash: true, cash_name: 'Walk-in', cash_trn: '3123', cash_address: 'Somewhere' });
  ok(cash.s === 200 && (await call('demo', 'GET', '/api/projects/' + cash.j.id)).j.cash_name === 'Walk-in', 'cash customer details stored');
  ok((await call('demo', 'GET', '/api/lab-location')).j.latitude > 0, 'lab location available');
  ok((await call('engineer.demo', 'PUT', '/api/lab-location', { latitude: 1, longitude: 1 })).s === 403, 'only configuration role may move the lab');

  // completion lock: date completed + stage Completed blocks new orders
  ok((await call('engineer.demo', 'PUT', '/api/projects/' + pr.j.id, { date_completed: '2026-06-01', stage: 'Construction' })).s === 200, 'date completed alone does not lock');
  const o1 = await call('engineer.demo', 'POST', '/api/orders', { project_id: pr.j.id });
  ok(o1.s === 200, 'order allowed while stage is not Completed');
  ok((await call('engineer.demo', 'PUT', '/api/projects/' + pr.j.id, { stage: 'Completed' })).s === 200 && (await call('demo', 'GET', '/api/projects/' + pr.j.id)).j.locked === true, 'completed project reports locked');
  const o2 = await call('engineer.demo', 'POST', '/api/orders', { project_id: pr.j.id });
  ok(o2.s === 400 && /no new work/i.test(o2.j.error), 'completed project refuses new orders');
  ok((await call('engineer.demo', 'POST', `/api/orders/${o1.j.id}/items`, { items: [{ confirmation_line_id: 1, quantity: 1 }] })).s === 400, 'completed project refuses new services');
  ok((await call('engineer.demo', 'PUT', '/api/projects/' + pr.j.id, { date_completed: null })).s === 200 && (await call('engineer.demo', 'POST', '/api/orders', { project_id: pr.j.id })).s === 200, 'clearing the completed date reopens the project');

  // ---------- files ----------
  const f1 = await sendFile('engineer.demo', '/api/files', { entity: 'project', entity_id: pr.j.id, category: 'Contract' }, [['spec.txt', 'hello world', 'text/plain'], ['data report.csv', 'a,b\n1,2', 'text/csv']]);
  ok(f1.s === 200 && f1.j.ids.length === 2, 'upload two files');
  const fl = (await call('engineer.demo', 'GET', `/api/files?entity=project&entity_id=${pr.j.id}`)).j;
  ok(fl.length === 2 && 'locked_at' in fl[0] && 'version' in fl[0] && fl.every((f) => f.category === 'Contract'), 'file list has lock time and version');
  ok((await call('demo', 'GET', '/api/files?entity=..%2Fx&entity_id=1')).s === 400, 'bad entity rejected');
  const fid = fl.find((f) => f.name === 'spec.txt').id;
  ok((await call('engineer.demo', 'PUT', '/api/files/' + fid, { category: 'Specification', note: 'v1 spec' })).s === 200, 'assign index (category) and note');
  ok((await call('engineer.demo', 'PUT', '/api/files/' + fid, { name: 'renamed spec.txt' })).s === 200, 'rename file');
  ok((await call('engineer.demo', 'PUT', '/api/files/' + fid, { lock: true })).s === 200, 'check out');
  ok((await call('manager.demo', 'PUT', '/api/files/' + fid, { lock: true })).s === 400, 'cannot check out twice');
  ok((await call('manager.demo', 'PUT', '/api/files/' + fid, { category: 'Other' })).s === 403, 'others cannot change a checked-out file');
  ok((await call('manager.demo', 'POST', `/api/files/${fid}/checkin`)).s === 403, 'others cannot check in');
  const locked = (await call('engineer.demo', 'GET', `/api/files?entity=project&entity_id=${pr.j.id}`)).j.find((f) => f.id === fid);
  ok(locked.locked_by === 'engineer.demo' && locked.locked_at && locked.name === 'renamed spec.txt' && locked.note === 'v1 spec', 'lock owner, time, name and note stored');
  const ci = await sendFile('engineer.demo', `/api/files/${fid}/checkin`, {}, [['edited.txt', 'hello edited world!', 'text/plain']]);
  ok(ci.s === 200 && ci.j.version === 2, 'check in with a new version');
  const after = (await call('engineer.demo', 'GET', `/api/files?entity=project&entity_id=${pr.j.id}`)).j.find((f) => f.id === fid);
  ok(!after.locked_by && after.version === 2 && after.size === 19, 'file unlocked, version 2, new size');
  ok((await getBin('engineer.demo', '/files/' + fid + '?download=1')).buf.toString() === 'hello edited world!', 'download returns the checked-in content');
  ok((await call('engineer.demo', 'POST', `/api/files/${fid}/checkin`)).s === 400, 'cannot check in a file that is not checked out');

  // zip package
  const z = await getBin('engineer.demo', `/api/files/zip?entity=project&entity_id=${pr.j.id}&label=Test%20project`);
  ok(z.s === 200 && z.type === 'application/zip' && /files\.zip/.test(z.disp) && z.buf.slice(0, 4).toString('hex') === '504b0304', 'zip download');
  const eocd = z.buf.length - 22;
  ok(z.buf.readUInt32LE(eocd) === 0x06054b50 && z.buf.readUInt16LE(eocd + 10) === 2, 'zip has two entries');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-a-zip-'));
  try {
    fs.writeFileSync(path.join(dir, 'p.zip'), z.buf);
    const t = execFileSync('unzip', ['-t', path.join(dir, 'p.zip')], { encoding: 'utf8' });
    ok(/No errors detected/.test(t), 'unzip verifies CRC of every entry');
    execFileSync('unzip', ['-o', '-q', path.join(dir, 'p.zip'), '-d', path.join(dir, 'x')]);
    const names = fs.readdirSync(path.join(dir, 'x'), { recursive: true });
    ok(names.some((n) => /Specification/.test(n)) && names.some((n) => /Contract/.test(n)), 'files are grouped in index folders');
    ok(fs.readFileSync(path.join(dir, 'x', 'Specification', 'renamed spec.txt'), 'utf8') === 'hello edited world!', 'zip content matches');
  } catch (e) { ok(false, 'unzip check failed: ' + e.message.split('\n')[0]); }
  fs.rmSync(dir, { recursive: true, force: true });
  ok((await getBin('engineer.demo', '/api/files/zip?entity=project&entity_id=999999')).s === 404, 'zip of an empty record is 404');
  ok((await getBin('engineer.demo', '/api/files/zip?entity=customer&entity_id=' + list[0].id + '&category=Nope')).s === 404, 'zip honours the category filter');
  const zero = require('../server/zip-store');
  const chunks = []; const info = zero.writeZip([{ name: 'a/ü.txt', read: () => Buffer.from('x') }, { name: 'b.txt', read: () => Buffer.alloc(0) }], (b) => chunks.push(b));
  const zb = Buffer.concat(chunks);
  ok(info.files === 2 && zb.length === info.bytes && zb.includes(Buffer.from('a/ü.txt', 'utf8')) && (zb.readUInt16LE(6) & 0x800) === 0x800, 'zip writer reports its size and flags UTF-8 names');
  const un = new Set(); ok(zero.entryName('Idx', 'a.txt', un) === 'Idx/a.txt' && zero.entryName('Idx', 'a.txt', un) === 'Idx/a (2).txt' && zero.entryName('', '../x', un) === '.._x', 'duplicate and unsafe names handled');

  // cleanup + delete rules
  ok((await call('demo', 'DELETE', '/api/files/' + fid)).s === 200, 'delete file');
  ok((await call('demo', 'DELETE', '/api/customers/' + cu.j.id)).s === 400, 'customer with projects cannot be deleted');
  const orders = (await call('demo', 'GET', '/api/orders')).j.filter((o) => o.project_id === pr.j.id);
  for (const o of orders) await call('demo', 'DELETE', '/api/orders/' + o.id);
  ok((await call('demo', 'DELETE', '/api/projects/' + pr.j.id)).s === 200 && (await call('demo', 'DELETE', '/api/projects/' + cash.j.id)).s === 200, 'projects deleted');
  ok((await call('demo', 'GET', '/api/contacts-all')).j.every((k) => k.project_id !== pr.j.id), 'project contacts removed with the project');
  const dc = await call('demo', 'DELETE', '/api/customers/' + cu.j.id);
  ok(dc.s === 200, 'customer deleted ' + JSON.stringify(dc.j));
  console.log(`\nE2E front office result: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
