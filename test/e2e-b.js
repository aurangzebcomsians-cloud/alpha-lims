// Area B checks (quotations & confirmations). Run against a throwaway instance:
//   T=$(mktemp -d); ALPHA_DATA=$T node server/seed.js && ALPHA_DATA=$T PORT=4412 node server/index.js &
//   BASE=http://localhost:4412 node test/e2e-b.js
const BASE = process.env.BASE || 'http://localhost:4412';
let pass = 0, fail = 0;
const jars = {};
const call = async (who, m, u, b) => {
  if (!jars[who]) {
    const r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha' }, body: JSON.stringify({ username: who, password: 'Alpha@2026' }) });
    jars[who] = r.headers.get('set-cookie').split(';')[0];
  }
  const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha', cookie: jars[who] }, body: b ? JSON.stringify(b) : undefined });
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch (_) {}
  return { s: r.status, j, t };
};
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const st = async (p, m) => ok((await p).s === 200, m);
const bad = async (p, code, m) => { const r = await p; ok(r.s === code, `${m} (got ${r.s})`); };

(async () => {
  const meta = (await call('demo', 'GET', '/api/x/quote-meta')).j;
  ok(meta.categories.length === 3 && meta.categories[0].abbr === 'ALP-Q', 'quote categories');
  ok(meta.defaults.q_def_scope && meta.defaults.headers.length >= 1 && meta.conf_sources.includes('Authorization'), 'default texts and sources');
  const projects = (await call('demo', 'GET', '/api/projects')).j;
  const proj = projects[0], proj2 = projects[1];
  const contacts = (await call('demo', 'GET', '/api/contacts?project_id=' + proj.id)).j;
  const svcs = (await call('demo', 'GET', '/api/x/services-picker')).j;
  ok(svcs.length > 5 && 'location' in svcs[0] && 'active' in svcs[0], 'services picker data');
  const ci = (await call('demo', 'GET', `/api/x/contact-info?project_id=${proj.id}&contact_id=${contacts[0].id}`)).j;
  ok(ci.attn_to && ci.to_address && ci.to_address.includes('\n'), 'contact info fills Attn and the To block');

  // ----- create with every header field -----
  const body = {
    category: 'Proposal for Geotechnical', quote_date: '2026-10-01', project_id: proj.id, subject: 'B-TEST', project_details: 'Special project title', signed_by: 2, contact_id: contacts[0].id, attn_to: 'Eng. Test', attn_pos: 'PM', to_address: 'Some Co\nRiyadh/Saudi Arabia',
    inquiry_via: 'Email', inquiry_ref: 'e-mail 01/10/2026', legacy_no: 'OLD-1', legacy_date: '2024-01-01', discount_pct: 5, vat_pct: 15, validity_days: 30, terms: 'Immediate', payment_method: 'Bank transfer', use_alt_form: false,
    remarks: 'R', add_remarks: 'AR', scope: 'S', site_clearance: 'SC', accessibility: 'AC', requires_noc: true, start_of_work: 'SW', expected_start: '2026-11-01', expected_completion: '2026-12-01', work_schedule: 'WS',
    header_tpl: 'Standard letterhead', header_text: 'H', footer_tpl: 'Standard footer', footer_text: 'F', inquiry_source: 'Referral', expected_value: 5000, win_probability: 60, competitors: 'X Co', market_outcome: 'Open',
    published_contacts: [{ contact_id: contacts[0].id, role: 'Addressee' }, { name: 'Manual Person', email: 'm@x.example', role: 'Copy to' }],
    lines: [
      { service_id: svcs[0].id, quantity: 100, unit_price: 100, accreditation: 'ISO 17025', borehole_depth: '0-30 m', test_limits: 'N/A', location: 'In-situ' },
      { service_id: svcs[1].id, quantity: 10, unit_price: 50, use_min: true, min_unit_price: 80, min_quantity: 20 },
      { service_id: svcs[2].id, quantity: 5, unit_price: 1000, accounted: false },
      { service_id: svcs[3].id, quantity: 0, price_only: true, unit_price: 70, no_group: true },
      { service_id: svcs[4].id, quantity: 7, unit_price: 10, included: true },
    ],
  };
  const c = await call('engineer.demo', 'POST', '/api/quotations', body);
  ok(c.s === 200, 'create quotation with all header fields');
  const full = (await call('demo', 'GET', `/api/x/quotations/${c.j.id}/full`)).j;
  ok(/^ALP-G-Q-\d\d-\d{5}$/.test(full.number) && full.rev === 0, 'number follows the category prefix: ' + full.number);
  ok(full.legacy_no === 'OLD-1' && full.attn_to === 'Eng. Test' && full.project_details === 'Special project title' && full.requires_noc === 1 && full.inquiry_source === 'Referral' && full.win_probability === 60 && full.header_tpl === 'Standard letterhead', 'header fields stored');
  ok(full.published.length === 2 && full.published[0].email && full.published[1].name === 'Manual Person', 'published contacts stored');
  ok(full.lines.length === 5 && full.lines[0].accreditation === 'ISO 17025' && full.lines[0].borehole_depth === '0-30 m', 'line extras stored');
  // totals: 100*100 + max(10,20)*max(50,80)=1600 + 0 (not accounted) + 0 + 0 = 11600; 5% = 580; vat on 11020 = 1653
  ok(full.subtotal === 11600 && full.discount_amount === 580 && full.tax_amount === 1653 && full.total === 12673, `totals with minimum prices / accounted / price only: ${full.subtotal} ${full.tax_amount} ${full.total}`);
  ok(full.file_status === 'Not created' && full.activity.length === 1 && full.activity[0].action === 'created', 'new quote has no document and one activity');
  await bad(call('engineer.demo', 'POST', '/api/quotations', { ...body, win_probability: 150 }), 400, 'win probability above 100 rejected');
  await bad(call('engineer.demo', 'POST', '/api/quotations', { ...body, expected_start: '2026-12-02', expected_completion: '2026-12-01' }), 400, 'completion before start rejected');
  const d2 = await call('engineer.demo', 'POST', '/api/quotations', { project_id: proj.id, contact_id: contacts[0].id, lines: [{ service_id: svcs[0].id, quantity: 1 }] });
  const dd = (await call('demo', 'GET', `/api/x/quotations/${d2.j.id}/full`)).j;
  ok(dd.number.startsWith('ALP-Q-') && dd.scope && dd.site_clearance && dd.attn_to && dd.to_address && dd.conditions, 'API-created quote gets default texts and the contact block');
  await st(call('engineer.demo', 'DELETE', '/api/quotations/' + d2.j.id), 'delete a draft');

  // ----- submit / document / decline / remove document / approve -----
  await st(call('engineer.demo', 'POST', `/api/quotations/${c.j.id}/action/submit`), 'submit');
  let x = (await call('demo', 'GET', `/api/x/quotations/${c.j.id}/full`)).j;
  ok(x.status === 'checking' && x.quote_file === `${x.number} Rev.0.html` && x.file_status === 'DOCUMENT CREATED' && x.quote_file_id, 'submit creates the quote document');
  const docR = await call('demo', 'GET', `/api/x/quotations/${c.j.id}/document`);
  ok(docR.s === 200 && docR.t.includes('Proposal for Geotechnical') && docR.t.includes('Sub-total'), 'stored document is the printed proposal');
  ok((await call('demo', 'GET', `/api/files?entity=quotation&entity_id=${c.j.id}`)).j.some((f) => f.name === x.quote_file), 'document is listed in the file manager');
  await bad(call('engineer.demo', 'PUT', '/api/quotations/' + c.j.id, { subject: 'x' }), 400, 'locked while checking');
  await bad(call('checker.demo', 'POST', `/api/quotations/${c.j.id}/action/decline`, {}), 400, 'decline needs a comment');
  await st(call('checker.demo', 'POST', `/api/quotations/${c.j.id}/action/decline`, { reason: 'Rate for ERT too low' }), 'decline');
  x = (await call('demo', 'GET', `/api/x/quotations/${c.j.id}/full`)).j;
  ok(x.status === 'declined' && x.decline_reason === 'Rate for ERT too low' && x.declined_at, 'declined with message');
  const wm = await fetch(BASE + '/print/quotation/' + c.j.id, { headers: { cookie: jars.demo } });
  ok((await wm.text()).includes('REMOVE &amp; RECREATE'), 'declined printout carries the cancel watermark');
  await bad(call('viewer.demo', 'POST', `/api/quotations/${c.j.id}/action/remove-document`), 403, 'viewer cannot remove the document');
  await st(call('engineer.demo', 'POST', `/api/quotations/${c.j.id}/action/remove-document`), 'remove document and recreate');
  x = (await call('demo', 'GET', `/api/x/quotations/${c.j.id}/full`)).j;
  ok(x.status === 'draft' && !x.quote_file && x.file_status === 'Not created' && !(await call('demo', 'GET', `/api/files?entity=quotation&entity_id=${c.j.id}`)).j.some((f) => f.name.endsWith('.html')), 'document removed, quote is a draft again');
  await st(call('engineer.demo', 'PUT', '/api/quotations/' + c.j.id, { subject: 'B-TEST fixed' }), 'edit after removing the document');
  await st(call('engineer.demo', 'POST', `/api/quotations/${c.j.id}/action/submit`), 'resubmit');
  await st(call('checker.demo', 'POST', `/api/quotations/${c.j.id}/action/check`, { comment: 'Rates verified' }), 'check with comment');
  await bad(call('checker.demo', 'POST', `/api/quotations/${c.j.id}/action/approve`), 403, 'checker cannot approve');
  await st(call('manager.demo', 'POST', `/api/quotations/${c.j.id}/action/approve`, { comment: 'OK to issue' }), 'approve with comment');
  x = (await call('demo', 'GET', `/api/x/quotations/${c.j.id}/full`)).j;
  ok(x.status === 'approved' && x.quote_file === `Approved-${x.number} Rev.0.html` && x.file_status === 'APPROVED DOCUMENT', 'approved document renamed');
  const acts = x.activity.map((a) => a.action).join(',');
  ok(acts === 'created,submit,decline,remove-document,submit,check,approve', 'approval activities recorded in order: ' + acts);
  ok(x.activity.find((a) => a.action === 'check').comment === 'Rates verified' && x.activity.find((a) => a.action === 'decline').actor === 'checker.demo', 'activity keeps who and the comment');
  const pr = await (await fetch(BASE + '/print/quotation/' + c.j.id, { headers: { cookie: jars.demo } })).text();
  ok(pr.includes('Proposal for Geotechnical') && pr.includes('Proposal #') && pr.includes('Contact person') && pr.includes('Total without tax') && pr.includes('Total with tax') && pr.includes('Scope of work') && pr.includes('Conditions') && pr.includes('Additional notes') && pr.includes('Yours faithfully'), 'proposal layout sections');
  ok(!pr.includes('NOT YET APPROVED') && !pr.includes('DRAFT'), 'approved printout has no watermark');
  ok(pr.includes('Sub-total'), 'group sub-totals printed');

  // ----- list data -----
  const list = (await call('demo', 'GET', '/api/quotations?latest=0')).j;
  const row = list.find((r) => r.id === c.j.id);
  ok(row && 'contact_mobile' in row && 'conf_count' in row && 'last_conf_no' in row && row.quote_file && row.project_department, 'list rows carry the extra columns');
  const queue = (await call('checker.demo', 'GET', '/api/quotations?status=checking,approval')).j;
  ok(Array.isArray(queue) && queue.every((r) => ['checking', 'approval'].includes(r.status)), 'approval queue filter');

  // ----- market data stays editable on an approved quotation -----
  await st(call('engineer.demo', 'PUT', `/api/x/quotations/${c.j.id}/market`, { market_outcome: 'Lost', lost_reason: 'Price too high', competitors: 'Terra Geo, Gulf Geo', win_probability: 10 }), 'market data can be updated after approval');
  ok((await call('demo', 'GET', `/api/x/quotations/${c.j.id}/full`)).j.lost_reason === 'Price too high', 'market update stored');
  await bad(call('engineer.demo', 'PUT', `/api/x/quotations/${c.j.id}/market`, { market_outcome: 'Dreaming' }), 400, 'unknown outcome rejected');
  await bad(call('viewer.demo', 'PUT', `/api/x/quotations/${c.j.id}/market`, { market_outcome: 'Won' }), 403, 'viewer cannot update market data');
  const mk = (await call('demo', 'GET', '/api/x/quote-market')).j;
  ok(mk.total > 10 && mk.bySource.length > 1 && mk.byOutcome.some((r) => r.label === 'Won') && Array.isArray(mk.competitors) && mk.pipeline.open >= 0 && mk.lostReasons.some((r) => r.label === 'Price too high'), 'market analysis aggregates');
  await st(call('engineer.demo', 'PUT', `/api/x/quotations/${c.j.id}/market`, { market_outcome: 'Open', lost_reason: null }), 'market outcome back to open');

  // ----- copy / revise -----
  const cp = await call('engineer.demo', 'POST', `/api/quotations/${c.j.id}/copy`, { project_id: proj2.id });
  const cpf = (await call('demo', 'GET', `/api/x/quotations/${cp.j.id}/full`)).j;
  ok(cpf.number !== x.number && cpf.number.startsWith('ALP-G-Q-') && cpf.rev === 0 && cpf.status === 'draft' && !cpf.contact_id && !cpf.legacy_no && cpf.lines.length === 5 && cpf.lines[0].accreditation === 'ISO 17025', 'copy gets a new number, keeps lines and clears the contact for another project');
  ok(cpf.activity[0].comment.includes('Copy of'), 'copy is logged');
  const rv = await call('engineer.demo', 'POST', `/api/quotations/${c.j.id}/revise`);
  const rvf = (await call('demo', 'GET', `/api/x/quotations/${rv.j.id}/full`)).j;
  ok(rvf.number === x.number && rvf.rev === 1 && rvf.status === 'draft' && rvf.published.length === 2 && rvf.attn_to === 'Eng. Test' && rvf.total === full.total, 'revision keeps number, header, contacts and totals');
  await st(call('engineer.demo', 'DELETE', '/api/quotations/' + rv.j.id), 'delete the draft revision');
  const gone = await call('demo', 'GET', `/api/x/quotations/${rv.j.id}/full`);
  ok(gone.s === 404, 'deleted revision is gone');
  await st(call('engineer.demo', 'DELETE', '/api/quotations/' + cp.j.id), 'delete the copy');

  // ----- confirm -----
  const lns = x.lines;
  const cf = await call('engineer.demo', 'POST', '/api/confirmations', { quotation_id: c.j.id, conf_ref: 'P.O NO 789', ref_date: '2026-10-05', conf_date: '2026-10-06', terms: '30 days', po_number: 'PO-789', discount_pct: 5, lines: [{ quotation_line_id: lns[0].id, quantity: 60 }, { quotation_line_id: lns[1].id, quantity: 10 }] });
  ok(cf.s === 200, 'create confirmation from the quote');
  const cff = (await call('demo', 'GET', `/api/x/confirmations/${cf.j.id}/full`)).j;
  ok(/^ALP-G-CF-\d\d-\d{5}$/.test(cff.number) && cff.conf_source === 'Confirmed Quote' && cff.conf_ref === 'P.O NO 789' && cff.ref_date === '2026-10-05' && cff.terms === '30 days' && cff.currency === 'SAR' && cff.sales_tax === 15 && cff.use_exact === 1 && cff.show_methods === 1, 'confirmation header fields: ' + cff.number);
  ok(cff.lines.length === 2 && cff.lines[0].borehole_depth === '0-30 m' && cff.lines[0].method !== undefined && cff.quote_number === x.number, 'confirmation lines carry the quote line details');
  // 60*100 + 10*50 = 6500; discount 5% = 325; tax on 6175 = 926.25; grand = 7101.25
  ok(cff.subtotal === 6500 && cff.discount_amount === 325 && cff.tax_amount === 926.25 && cff.grand_total === 7101.25 && cff.total === 6175, `confirmation financials: ${cff.subtotal} ${cff.tax_amount} ${cff.grand_total}`);
  ok(cff.status === 'draft' && cff.activity[0].action === 'created', 'confirmation starts as needing review');
  const qa = (await call('demo', 'GET', `/api/x/quotations/${c.j.id}/full`)).j;
  ok(qa.status === 'part_confirmed' && qa.last_conf_no === cff.number && qa.activity.some((a) => a.action === 'confirmed'), 'quote shows part confirmed, last confirmation and an activity');
  const lst = (await call('demo', 'GET', '/api/confirmations')).j.find((r) => r.id === cf.j.id);
  ok(lst && lst.customer_id && 'contact_mobile' in lst && lst.file_count === 0 && lst.conf_source === 'Confirmed Quote', 'confirmation list carries the extra columns');
  // contract review: second person
  const mine = await call('manager.demo', 'POST', '/api/confirmations', { quotation_id: c.j.id, conf_ref: 'PO-2', lines: [{ quotation_line_id: lns[0].id, quantity: 5 }] });
  await bad(call('manager.demo', 'POST', `/api/confirmations/${mine.j.id}/action/approve`), 400, 'the person who entered a confirmation cannot review it (non-admin)');
  await bad(call('engineer.demo', 'POST', `/api/confirmations/${cf.j.id}/action/approve`), 403, 'engineer cannot approve');
  await st(call('manager.demo', 'POST', `/api/confirmations/${cf.j.id}/action/approve`, { comment: 'PO checked' }), 'second person approves');
  await bad(call('engineer.demo', 'PUT', '/api/confirmations/' + cf.j.id, { remarks: 'x' }), 400, 'approved confirmation is locked');
  await st(call('manager.demo', 'POST', `/api/confirmations/${cf.j.id}/action/unapprove`, { comment: 'Wrong quantity on line 1' }), 'manager cancels approval');
  let cf2 = (await call('demo', 'GET', `/api/x/confirmations/${cf.j.id}/full`)).j;
  ok(cf2.status === 'draft' && cf2.cancelled_by === 'manager.demo' && cf2.cancel_note === 'Wrong quantity on line 1' && cf2.activity.map((a) => a.action).join() === 'created,approved,approval-cancelled', 'cancel approval keeps who, when and why');
  await st(call('engineer.demo', 'PUT', '/api/confirmations/' + cf.j.id, { conf_ref: 'P.O NO 789-B', receipt_date: '2026-10-07', sample_desc: 'Desc', show_depth: true, show_prices: false, duration_days: 45, sales_tax: 10, lines: [{ id: cf2.lines[0].id, quantity: 50, unit_price: 100, method: 'MM' }, { service_id: svcs[5].id, description: 'Extra confirmed service', unit: 'm', unit_price: 10, quantity: 20 }] }), 'edit confirmation header and lines');
  cf2 = (await call('demo', 'GET', `/api/x/confirmations/${cf.j.id}/full`)).j;
  ok(cf2.conf_ref === 'P.O NO 789-B' && cf2.show_depth === 1 && cf2.show_prices === 0 && cf2.duration_days === 45 && cf2.lines.length === 3 && cf2.lines[0].method === 'MM' && cf2.lines[0].quantity === 50, 'edited confirmation saved');
  // 50*100 + 10*50 + 20*10 = 5700 ; 5% = 285; tax 10% of 5415 = 541.5
  ok(cf2.subtotal === 5700 && cf2.discount_amount === 285 && cf2.tax_amount === 541.5 && cf2.grand_total === 5956.5, `financials follow the edit and the tax rate: ${cf2.subtotal} ${cf2.tax_amount} ${cf2.grand_total}`);
  await st(call('manager.demo', 'POST', `/api/confirmations/${cf.j.id}/action/approve`), 'approve again');
  const cprint = await (await fetch(BASE + '/print/confirmation/' + cf.j.id, { headers: { cookie: jars.demo } })).text();
  ok(cprint.includes('Confirmation ref.') && cprint.includes('P.O NO 789-B') && !cprint.includes('NOT REVIEWED') && !cprint.includes('Price (SAR)'), 'confirmation printout follows the show-prices option');

  // work cannot exceed the confirmed quantity
  const ord = await call('engineer.demo', 'POST', '/api/orders', { project_id: proj.id });
  await bad(call('engineer.demo', 'POST', `/api/orders/${ord.j.id}/items`, { items: [{ confirmation_line_id: cf2.lines[0].id, quantity: 51 }] }), 400, 'cannot register more than the confirmed quantity');
  await st(call('engineer.demo', 'POST', `/api/orders/${ord.j.id}/items`, { items: [{ confirmation_line_id: cf2.lines[0].id, quantity: 50 }] }), 'register the confirmed quantity');
  await bad(call('manager.demo', 'POST', `/api/confirmations/${cf.j.id}/action/unapprove`), 400, 'approval cannot be cancelled once orders use it');
  await bad(call('engineer.demo', 'PUT', '/api/confirmations/' + cf.j.id, { lines: [{ id: cf2.lines[0].id, remove: true }] }), 400, 'cannot edit an approved confirmation');
  await st(call('manager.demo', 'DELETE', '/api/confirmations/' + mine.j.id), 'delete the unreviewed confirmation');

  // ----- direct confirmation -----
  const dir = await call('engineer.demo', 'POST', '/api/confirmations', { kind: 'direct', project_id: proj.id, category_name: 'Proposal for Materials Testing', subject: 'GBR test', authorization: 'Cash payment', conf_ref: 'CASH PAYMENT RECEIPT NO 123', ref_date: '2026-10-08', receipt_no: '123', receipt_date: '2026-10-08', terms: 'Immediate', sample_desc: 'Cavity detection', use_exact: true, show_prices: true,
    lines: [{ service_id: svcs[0].id, quantity: 1000, unit_price: 100 }] });
  ok(dir.s === 200, 'create direct confirmation');
  const dirf = (await call('demo', 'GET', `/api/x/confirmations/${dir.j.id}/full`)).j;
  ok(/^ALP-MT-CF-/.test(dirf.number) && dirf.conf_source === 'Authorization' && dirf.receipt_no === '123' && dirf.receipt_date === '2026-10-08' && dirf.kind === 'direct' && dirf.to_address && dirf.subtotal === 100000, 'direct confirmation: source Authorization, receipt, category prefix ' + dirf.number);
  await bad(call('engineer.demo', 'POST', '/api/confirmations', { kind: 'direct', project_id: proj.id, lines: [{ service_id: svcs[0].id, quantity: 1 }] }), 400, 'direct confirmation needs an authorization');
  await st(call('manager.demo', 'POST', `/api/confirmations/${dir.j.id}/action/approve`), 'approve the direct confirmation');
  await bad(call('engineer.demo', 'DELETE', '/api/confirmations/' + dir.j.id), 403, 'engineer cannot delete');

  // ----- defaults / permissions -----
  await bad(call('engineer.demo', 'PUT', '/api/x/quote-defaults', { q_def_scope: 'x' }), 403, 'defaults need config permission');
  const nd = await call('manager.demo', 'PUT', '/api/x/quote-defaults', { q_def_work_schedule: 'To be agreed with the client.', headers: [{ name: 'Standard letterhead', text: '' }, { name: 'Draft header', text: 'Draft' }] });
  ok(nd.s === 200 && nd.j.q_def_work_schedule === 'To be agreed with the client.' && nd.j.headers.length === 2, 'default texts can be changed');
  const d3 = await call('engineer.demo', 'POST', '/api/quotations', { project_id: proj.id, lines: [{ service_id: svcs[0].id, quantity: 1 }] });
  ok((await call('demo', 'GET', `/api/x/quotations/${d3.j.id}/full`)).j.work_schedule === 'To be agreed with the client.', 'new quotes use the changed defaults');
  await call('engineer.demo', 'DELETE', '/api/quotations/' + d3.j.id);
  await call('manager.demo', 'PUT', '/api/x/quote-defaults', { q_def_work_schedule: 'To be agreed.' });
  ok((await call('viewer.demo', 'GET', '/api/x/quotations/1/full')).s === 200 && (await call('viewer.demo', 'POST', '/api/quotations', { project_id: proj.id })).s === 403, 'viewer can read but not write');

  // ----- demo data completeness (seed) -----
  const all = (await call('demo', 'GET', '/api/quotations?latest=0')).j;
  const seeded = all.filter((r) => r.status !== 'draft' && r.id !== c.j.id);
  ok(seeded.filter((r) => r.quote_file).length >= seeded.length * 0.9, 'seeded non-draft quotations have a quote document');
  const sample = (await call('demo', 'GET', `/api/x/quotations/${seeded[seeded.length - 1].id}/full`)).j;
  ok(sample.activity.length >= 3 && sample.published.length >= 1 && sample.project_details && sample.inquiry_source && sample.expected_value != null, 'seeded quote has history, contacts, project details and market data');
  const cfs = (await call('demo', 'GET', '/api/confirmations')).j;
  ok(cfs.filter((r) => r.conf_ref).length >= cfs.length * 0.9 && cfs.filter((r) => r.conf_source).length === cfs.length, 'seeded confirmations carry reference and source');

  console.log(`\nE2E B result: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
