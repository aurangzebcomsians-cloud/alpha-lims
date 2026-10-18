// Finance & deliveries (area C2) checks. Run against a throwaway instance:
//   T=$(mktemp -d); ALPHA_DATA=$T node server/seed.js && ALPHA_DATA=$T PORT=4414 node server/index.js &
//   BASE=http://localhost:4414 node test/e2e-c2.js
const BASE = process.env.BASE || 'http://localhost:4414';
const jar = {};
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } };
const login = async (u) => { const r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha' }, body: JSON.stringify({ username: u, password: 'Alpha@2026' }) }); jar[u] = r.headers.get('set-cookie').split(';')[0]; };
const call = async (u, m, url, b) => {
  if (!jar[u]) await login(u);
  const r = await fetch(BASE + url, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha', cookie: jar[u] }, body: b ? JSON.stringify(b) : undefined });
  let j = null; try { j = await r.json(); } catch (_) {}
  return { s: r.status, j };
};
const text = async (u, url) => { if (!jar[u]) await login(u); const r = await fetch(BASE + url, { headers: { cookie: jar[u] } }); return { s: r.status, t: await r.text(), type: r.headers.get('content-type'), buf: null }; };
const near = (a, b) => Math.abs(a - b) < 0.011;

(async () => {
  // ---------- lookups ----------
  const L = (await call('demo', 'GET', '/api/finance/lookups')).j;
  ok(L.departments.length >= 6 && L.departments.some((d) => d.abbr === 'GPH-I' && d.name === 'Geophysical') && L.departments.some((d) => d.abbr === 'ADMI'), 'department lookup', L.departments);
  ok(L.vat_types.includes('Export') && L.delivery_methods.includes('WhatsApp') && L.erp_connected === false, 'lookups carry vat types, delivery methods and ERP flag');

  // ---------- list ----------
  const list = (await call('demo', 'GET', '/api/invoices')).j;
  ok(list.length > 40 && 'erp_invoice' in list[0] && 'proforma_date' in list[0] && 'project_code' in list[0] && 'type' in list[0], 'invoice list has the spec columns');
  ok(list.every((v) => v.dot === (v.status === 'approved' ? 'green' : 'orange')), 'status dot: green approved / orange draft');
  ok(list.some((v) => v.status === 'approved' && v.date_accounted) && list.some((v) => v.erp_transferred_at && v.erp_invoice), 'seed: date accounted and ERP refs filled');
  ok(list.some((v) => v.advance) && list.some((v) => v.monthly_invoice) && list.some((v) => v.dept_abbr === 'ADMI'), 'seed: advance, monthly and department invoices exist');
  ok(list.some((v) => v.retention_pct > 0 && near(v.net_due, v.total - v.retention_amount)), 'seed: retention reduces the net due');

  // ---------- create with department ----------
  const proj = (await call('demo', 'GET', '/api/projects')).j.find((p) => p.done > p.inv && p.done > 1) || (await call('demo', 'GET', '/api/projects')).j[0];
  const mgr = (await call('demo', 'GET', '/api/meta')).j.employees[0];
  const contacts = (await call('demo', 'GET', '/api/contacts?project_id=' + proj.id)).j;
  const c0 = await call('engineer.demo', 'POST', '/api/invoices', { project_id: proj.id, department: 'GPH-I', inv_date: '2026-10-05', custom_ref: 'PO-77', invoice_period: 'Sep 2026', proforma_date: '2026-10-01', delivery_date: '2026-10-04', acct_mgr: mgr.id, analytic_tag: 'General', contact_id: contacts[0]?.id, to_recipients: 'a@b.example', attn_to: 'A. B.', attn_pos: 'PM', vat_type: 'Local', vat_profile: 'Standard (15%)', currency: 'SAR', retention_pct: 10, terms: '30 days', batch_no: 'B-1', discount_pct: 0 });
  ok(c0.s === 200 && c0.j.id, 'create invoice with department and header fields', c0);
  const inv = (await call('demo', 'GET', '/api/invoices/' + c0.j.id)).j;
  ok(/^GPH-I-26-\d{5}$/.test(inv.number) && inv.department === 'Geophysical' && inv.dept_abbr === 'GPH-I', 'department decides the number prefix', inv.number);
  ok(inv.custom_ref === 'PO-77' && inv.invoice_period === 'Sep 2026' && inv.proforma_date === '2026-10-01' && inv.delivery_date === '2026-10-04' && inv.acct_mgr === mgr.id && inv.retention_pct === 10 && inv.attn_to === 'A. B.' && inv.batch_no === 'B-1', 'header fields stored');
  ok(inv.due_date === '2026-11-04', 'due date follows the payment terms', inv.due_date);
  const adm = await call('engineer.demo', 'POST', '/api/invoices', { project_id: proj.id, department: 'ADMI' });
  ok(adm.s === 200, 'create ADMI invoice');
  ok(/^ADMI-26-\d{5}$/.test((await call('demo', 'GET', '/api/invoices/' + adm.j.id)).j.number), 'ADMI prefix has no -I- part');
  const legacy = await call('engineer.demo', 'POST', '/api/invoices', { project_id: proj.id });
  ok(/^ALP-I-/.test((await call('demo', 'GET', '/api/invoices/' + legacy.j.id)).j.number), 'no department keeps the ALP-I numbering');
  for (const id of [adm.j.id, legacy.j.id]) await call('engineer.demo', 'DELETE', '/api/invoices/' + id);

  // ---------- validation ----------
  ok((await call('engineer.demo', 'POST', '/api/invoices', { project_id: proj.id, department: 'NOPE' })).s === 400, 'unknown department rejected');
  ok((await call('engineer.demo', 'PUT', '/api/invoices/' + inv.id, { retention_pct: 120 })).s === 400, 'retention above 100 rejected');
  ok((await call('engineer.demo', 'PUT', '/api/invoices/' + inv.id, { proforma_date: '13/05/2025' })).s === 400, 'bad date rejected');
  ok((await call('engineer.demo', 'PUT', '/api/invoices/' + inv.id, { vat_type: 'Weird' })).s === 400, 'unknown VAT type rejected');
  ok((await call('engineer.demo', 'PUT', '/api/invoices/' + inv.id, { advance: true, dp_percent: 0, dp_value: 0 })).s === 400, 'advance needs a down payment value');
  ok((await call('viewer.demo', 'PUT', '/api/invoices/' + inv.id, { custom_ref: 'x' })).s === 403, 'viewer cannot edit');

  // ---------- pick lines: completed by default, toggles ----------
  const cDef = (await call('demo', 'GET', `/api/invoices/${inv.id}/candidates`)).j;
  const cAll = (await call('demo', 'GET', `/api/invoices/${inv.id}/candidates?all=1`)).j;
  const cAcc = (await call('demo', 'GET', `/api/invoices/${inv.id}/candidates?all=1&accounted=1`)).j;
  ok(cDef.length > 0 && cDef.every((c) => c.completed === 1 && !c.accounted), 'default pick list: completed, not yet accounted', cDef.length);
  ok(cAll.length >= cDef.length, 'uncompleted toggle adds rows');
  ok(cAcc.length >= cAll.length, 'accounted toggle never hides rows');
  ok('order_date' in cDef[0] && 'service_code' in cDef[0] && 'bill_qty' in cDef[0], 'pick rows carry order date and test id');
  const take = cDef.slice(0, 2);
  ok((await call('engineer.demo', 'POST', `/api/invoices/${inv.id}/items`, { item_ids: take.map((c) => c.id) })).s === 200, 'add lines');
  let v = (await call('demo', 'GET', '/api/invoices/' + inv.id)).j;
  const cAcc2 = (await call('demo', 'GET', `/api/invoices/${inv.id}/candidates?all=1&accounted=1`)).j;
  ok(take.every((t) => cAcc2.some((c) => c.id === t.id && c.accounted === 1 && c.accounted_in === v.number)) && !(await call('demo', 'GET', `/api/invoices/${inv.id}/candidates`)).j.some((c) => take.some((t) => t.id === c.id)), 'accounted rows show their invoice and leave the default pick list');
  const sub = take.reduce((s, c) => s + c.bill_qty * c.unit_price, 0);
  ok(v.lines.length === 2 && near(v.subtotal, sub) && 'quote_no' in v.lines[0] && 'confirmation_no' in v.lines[0] && 'delivery_no' in v.lines[0], 'lines carry quote / confirmation / delivery refs', v.lines[0]);
  // retention + financials panel
  const f1 = v.financials;
  ok(near(f1.total_lines, sub) && near(f1.tax_amount, sub * 0.15) && near(f1.grand_total, sub * 1.15) && near(f1.retention_amount, sub * 0.10) && near(f1.net_due, sub * 1.15 - sub * 0.10) && near(f1.remaining, f1.net_due), 'financials: retention held back from the amount due', f1);
  // per-line edit
  const l0 = v.lines[0];
  ok((await call('engineer.demo', 'PUT', `/api/invoices/${inv.id}/lines/${l0.id}`, { quantity: 10, unit_price: 100, remarks: 'agreed on site' })).s === 200, 'edit a line');
  v = (await call('demo', 'GET', '/api/invoices/' + inv.id)).j;
  ok(near(v.lines.find((l) => l.id === l0.id).line_total, 1000) && v.lines.find((l) => l.id === l0.id).remarks === 'agreed on site', 'line edit recalculates the line');
  ok((await call('engineer.demo', 'PUT', `/api/invoices/${inv.id}/lines/${l0.id}`, { quantity: -1 })).s === 400, 'negative quantity rejected');
  // manual line
  const ml = await call('engineer.demo', 'POST', `/api/invoices/${inv.id}/lines`, { description: 'Mobilisation', unit: 'lump sum', quantity: 1, unit_price: 2500 });
  ok(ml.s === 200, 'manual line added');
  v = (await call('demo', 'GET', '/api/invoices/' + inv.id)).j;
  ok(v.lines.length === 3 && v.lines.some((l) => l.source === 'manual' && l.description === 'Mobilisation'), 'manual line is listed (no activity)');
  ok((await call('engineer.demo', 'POST', `/api/invoices/${inv.id}/lines`, { description: '', quantity: 1, unit_price: 1 })).s === 400, 'manual line needs a description');
  // VAT type Export -> no tax
  await call('engineer.demo', 'PUT', '/api/invoices/' + inv.id, { vat_type: 'Export' });
  v = (await call('demo', 'GET', '/api/invoices/' + inv.id)).j;
  ok(v.tax_amount === 0 && near(v.total, v.subtotal), 'export invoices carry no VAT', [v.tax_amount, v.total]);
  await call('engineer.demo', 'PUT', '/api/invoices/' + inv.id, { vat_type: 'Local', discount_pct: 5 });
  v = (await call('demo', 'GET', '/api/invoices/' + inv.id)).j;
  ok(near(v.discount_amount, v.subtotal * 0.05) && near(v.financials.total_after_discount, v.subtotal * 0.95) && near(v.tax_amount, v.subtotal * 0.95 * 0.15), 'discount % then VAT', v.financials);
  // advance down payment
  await call('engineer.demo', 'PUT', '/api/invoices/' + inv.id, { advance: true, dp_percent: 30, dp_description: 'Mobilisation', retention_pct: 0 });
  v = (await call('demo', 'GET', '/api/invoices/' + inv.id)).j;
  ok(v.advance === 1 && near(v.dp_amount, v.total * 0.3) && near(v.financials.net_due, v.total * 0.3) && v.type === 'Advance', 'advance invoice: down payment is the amount due', v.financials);
  await call('engineer.demo', 'PUT', '/api/invoices/' + inv.id, { advance: false });
  v = (await call('demo', 'GET', '/api/invoices/' + inv.id)).j;
  ok(v.advance === 0 && v.dp_percent === 0 && v.dp_amount === 0, 'switching advance off clears the down payment');
  await call('engineer.demo', 'PUT', '/api/invoices/' + inv.id, { retention_pct: 5 });

  // ---------- print ----------
  let pr = await text('demo', '/print/invoice/' + inv.id);
  ok(pr.s === 200 && pr.t.includes('Bill of quantity') && pr.t.includes('جدول الكميات') && pr.t.includes('<svg') && pr.t.includes('Retention') && pr.t.includes('V.A.T.') && pr.t.includes('Bill to') && pr.t.includes('DRAFT'), 'BoQ print: bilingual, QR, retention, draft');

  // ---------- finance workflow ----------
  ok((await call('engineer.demo', 'POST', `/api/invoices/${inv.id}/action/approve`)).s === 403, 'engineer cannot approve');
  ok((await call('finance.demo', 'POST', `/api/invoices/${inv.id}/action/approve`)).s === 200, 'finance approves');
  v = (await call('demo', 'GET', '/api/invoices/' + inv.id)).j;
  ok(v.dot === 'green' && v.date_accounted === new Date().toISOString().slice(0, 10), 'green dot and date accounted on approval');
  ok((await call('engineer.demo', 'PUT', '/api/invoices/' + inv.id, { custom_ref: 'x' })).s === 400, 'approved invoice is locked');
  ok((await call('engineer.demo', 'PUT', `/api/invoices/${inv.id}/lines/${l0.id}`, { quantity: 2 })).s === 400 && (await call('engineer.demo', 'POST', `/api/invoices/${inv.id}/lines`, { description: 'x', quantity: 1, unit_price: 1 })).s === 400 && (await call('engineer.demo', 'DELETE', `/api/invoices/${inv.id}/lines`)).s === 400, 'approved invoice lines are locked');
  // sales tax needs TRN
  const cust = (await call('demo', 'GET', '/api/customers/' + v.customer_id)).j;
  const hadTrn = !!cust.tax_no;
  if (hadTrn) await call('demo', 'PUT', '/api/customers/' + cust.id, { tax_no: '', has_identity: false });
  const t1 = await call('finance.demo', 'POST', `/api/invoices/${inv.id}/action/tax`);
  ok(t1.s === 400 && /Customer TRN No does not exist/.test(t1.j.error), 'sales tax approval without TRN: "Customer TRN No does not exist"', t1.j);
  await call('demo', 'PUT', '/api/customers/' + cust.id, { tax_no: '300123456700003', has_identity: true });
  ok((await call('finance.demo', 'POST', `/api/invoices/${inv.id}/action/tax`)).s === 200, 'tax invoice issued once the customer has a TRN');
  v = (await call('demo', 'GET', '/api/invoices/' + inv.id)).j;
  ok(v.tax_invoice === 1 && /^ALP-TX-/.test(v.tax_invoice_no) && v.type === 'Tax invoice', 'tax invoice number assigned');
  pr = await text('demo', '/print/invoice/' + inv.id);
  ok(pr.t.includes('Tax invoice') && pr.t.includes('فاتورة ضريبية') && pr.t.includes('ZATCA') && !pr.t.includes('DRAFT'), 'tax invoice print: bilingual with ZATCA QR');
  if (!hadTrn) await call('demo', 'PUT', '/api/customers/' + cust.id, { tax_no: '', has_identity: false });

  // ---------- ERP stub ----------
  ok((await call('engineer.demo', 'POST', `/api/invoices/${inv.id}/erp-transfer`)).s === 403, 'engineer cannot transfer to ERP');
  const e1 = await call('finance.demo', 'POST', `/api/invoices/${inv.id}/erp-transfer`, { erp_order: 'SO-1', erp_invoice: 'AR-9' });
  ok(e1.s === 200 && e1.j.connected === false && /not connected/i.test(e1.j.note), 'ERP transfer is a stub with a clear note', e1.j);
  v = (await call('demo', 'GET', '/api/invoices/' + inv.id)).j;
  ok(v.erp_transferred_at && v.erp_order === 'SO-1' && v.erp_invoice === 'AR-9' && v.erp_status === 'transferred', 'ERP refs and transfer mark stored');
  ok((await call('finance.demo', 'POST', `/api/invoices/${inv.id}/erp-transfer`)).s === 400, 'cannot transfer twice');
  ok((await call('finance.demo', 'PUT', `/api/invoices/${inv.id}/erp`, { erp_proforma: 'PF-3' })).s === 200 && (await call('demo', 'GET', '/api/invoices/' + inv.id)).j.erp_proforma === 'PF-3', 'ERP refs editable by finance');
  ok((await call('finance.demo', 'POST', `/api/invoices/${inv.id}/action/unapprove`)).s === 400, 'tax invoice / ERP transfer blocks cancelling approval');
  // an untouched approved invoice: cancel approval allowed when not transferred
  const plain = (await call('demo', 'GET', '/api/invoices')).j.find((x) => x.status === 'approved' && !x.tax_invoice && !x.erp_transferred_at && x.paid === 0);
  if (plain) {
    ok((await call('finance.demo', 'POST', `/api/invoices/${plain.id}/action/unapprove`)).s === 200 && (await call('demo', 'GET', '/api/invoices/' + plain.id)).j.date_accounted == null, 'cancel approval clears the accounted date');
    await call('finance.demo', 'POST', `/api/invoices/${plain.id}/action/approve`);
  }

  // ---------- send log ----------
  ok((await call('finance.demo', 'POST', `/api/invoices/${inv.id}/send`, { channel: 'Pigeon' })).s === 400, 'send needs a known channel');
  ok((await call('finance.demo', 'POST', `/api/invoices/${inv.id}/send`, { channel: 'WhatsApp', to: '+966500000000', note: 'hi' })).s === 200, 'send logged');
  const sends = (await call('demo', 'GET', `/api/invoices/${inv.id}/sends`)).j;
  v = (await call('demo', 'GET', '/api/invoices/' + inv.id)).j;
  ok(sends.length === 1 && sends[0].channel === 'WhatsApp' && sends[0].sent_by === 'finance.demo' && v.last_sent_via === 'WhatsApp' && v.sends.length === 1, 'send log has timestamp, channel and user', sends);

  // ---------- deliveries ----------
  const dl = (await call('demo', 'GET', '/api/deliveries')).j;
  ok(dl.length > 25 && 'stage' in dl[0] && 'project_number' in dl[0] && 'contact_title' in dl[0] && 'prepared_by' in dl[0] && 'line_count' in dl[0], 'delivery list has the spec columns');
  ok(dl.every((d) => d.dot === (d.status === 'approved' ? 'green' : 'orange')), 'delivery dot: orange / green');
  ok(dl.some((d) => d.stage === 'incomplete' && d.incomplete === 1 && d.line_count === 0), 'an incomplete delivery is flagged');
  ok(dl.some((d) => d.stage === 'sent') && dl.some((d) => d.stage === 'pdf') && dl.some((d) => d.stage === 'approved'), 'delivery stages are populated');
  ok(dl.filter((d) => d.pdf_created).every((d) => d.receipt_file_id), 'every created receipt has its PDF attachment');
  const dproj = (await call('demo', 'GET', '/api/projects')).j.find((p) => p.rep > p.del && p.state !== 'completed');
  const withRep = dproj || (await call('demo', 'GET', '/api/projects')).j[0];
  const dc = await call('engineer.demo', 'POST', '/api/deliveries', { project_id: withRep.id, department: 'Geophysical', method: 'Courier', tracking_ref: 'TRK-1', sent_to: 'x@y.example', received_by: 'Eng. Sami by email', signed_due: '2026-12-01', delivery_notes: 'internal' });
  ok(dc.s === 200, 'create delivery with tracking', dc);
  let d = (await call('demo', 'GET', '/api/deliveries/' + dc.j.id)).j;
  ok(d.stage === 'incomplete' && d.tracking_ref === 'TRK-1' && d.method === 'Courier' && d.signed_due === '2026-12-01' && d.signed_required === 1 && d.department === 'Geophysical', 'delivery header / additional fields stored', d);
  ok((await call('engineer.demo', 'PUT', '/api/deliveries/' + d.id, { signed_due: 'soon' })).s === 400, 'bad signed-copy date rejected');
  ok((await call('engineer.demo', 'POST', `/api/deliveries/${d.id}/action/pdf`)).s === 400, 'PDF needs reports first');
  const cand = (await call('demo', 'GET', `/api/deliveries/${d.id}/candidates`)).j;
  ok(cand.length > 0 && 'description' in cand[0] && 'order_number' in cand[0], 'pick list: approved, undelivered reports with description');
  ok((await call('engineer.demo', 'POST', `/api/deliveries/${d.id}/items`, { report_ids: cand.slice(0, 2).map((c) => c.id) })).s === 200, 'add reports');
  d = (await call('demo', 'GET', '/api/deliveries/' + d.id)).j;
  ok(d.stage === 'draft' && d.line_count === Math.min(2, cand.length) && 'invoice_no' in d.lines[0] && 'description' in d.lines[0], 'delivery lines carry description and invoice refs');
  // receipt PDF
  ok((await call('engineer.demo', 'POST', `/api/deliveries/${d.id}/action/pdf`)).s === 200, 'create receipt PDF');
  d = (await call('demo', 'GET', '/api/deliveries/' + d.id)).j;
  ok(d.pdf_created === 1 && d.receipt_file_id && d.stage === 'pdf' && d.files.some((f) => f.id === d.receipt_file_id && f.category === 'Delivery receipt' && f.name === d.number + '.pdf'), 'receipt PDF stored as an attachment and linked');
  const fr = await fetch(BASE + '/files/' + d.receipt_file_id, { headers: { cookie: jar.demo } });
  const buf = Buffer.from(await fr.arrayBuffer());
  ok(fr.status === 200 && /pdf/.test(fr.headers.get('content-type')) && buf.slice(0, 5).toString() === '%PDF-' && buf.toString('latin1').includes(d.number) && buf.toString('latin1').includes('DELIVERY RECEIPT'), 'receipt is a real PDF with the delivery number');
  const oldFile = d.receipt_file_id;
  await call('engineer.demo', 'POST', `/api/deliveries/${d.id}/action/pdf`);
  d = (await call('demo', 'GET', '/api/deliveries/' + d.id)).j;
  ok(oldFile && d.files.filter((f) => f.category === 'Delivery receipt').length === 1, 're-creating the PDF replaces the old receipt');
  // print layout
  const dp = await text('demo', '/print/delivery/' + d.id);
  ok(dp.s === 200 && dp.t.includes('Delivery receipt') && dp.t.includes('Delivered By Signature') && dp.t.includes('Received By Signature') && dp.t.includes('<rect') && dp.t.includes('Project location') && dp.t.includes('Project number'), 'delivery print: signature boxes, barcode, project fields');
  ok(dp.t.includes('Delivery for') && dp.t.includes('Prepared by') && dp.t.includes('UNSIGNED') && dp.t.includes('Tracking'), 'delivery print: delivery-for, prepared-by, unsigned watermark');
  // send log
  ok((await call('engineer.demo', 'POST', `/api/deliveries/${d.id}/send`, { channel: 'Email', to: 'x@y.example', subject: 'Receipt' })).s === 200, 'send by e-mail logged');
  d = (await call('demo', 'GET', '/api/deliveries/' + d.id)).j;
  ok(d.stage === 'sent' && d.sent_via === 'Email' && d.sent_at && d.sends.length === 1 && d.sends[0].to_addr === 'x@y.example', 'sent-via log and stage', d.sends);
  // approve: signed copy upload
  ok((await call('engineer.demo', 'POST', `/api/deliveries/${d.id}/action/approve`)).s === 403, 'engineer cannot approve a delivery');
  const fd = new FormData(); fd.append('entity', 'delivery'); fd.append('entity_id', String(d.id)); fd.append('category', 'Signed copy'); fd.append('file', new Blob(['%PDF-1.4 signed'], { type: 'application/pdf' }), 'signed.pdf');
  const up = await fetch(BASE + '/api/files', { method: 'POST', headers: { 'X-Requested-With': 'alpha', cookie: jar['engineer.demo'] }, body: fd });
  ok(up.status === 200, 'attach the signed copy', up.status);
  ok((await call('manager.demo', 'POST', `/api/deliveries/${d.id}/action/approve`)).s === 200, 'approve the delivery');
  d = (await call('demo', 'GET', '/api/deliveries/' + d.id)).j;
  ok(d.dot === 'green' && d.stage === 'approved' && d.signed_received_at && d.signed_files === 1 && d.date_received, 'green: signed copy received and approved', d);
  ok((await call('engineer.demo', 'PUT', '/api/deliveries/' + d.id, { tracking_ref: 'x' })).s === 400, 'approved delivery is locked');
  ok((await call('manager.demo', 'POST', `/api/deliveries/${d.id}/action/unapprove`)).s === 200 && (await call('demo', 'GET', '/api/deliveries/' + d.id)).j.signed_received_at == null, 'cancel approval clears the signed-copy timestamp');
  // delete releases the reports
  const before = (await call('demo', 'GET', `/api/deliveries/${d.id}/candidates`)).j.length;
  ok((await call('manager.demo', 'DELETE', '/api/deliveries/' + d.id)).s === 200, 'delete delivery');
  const stillThere = (await call('demo', 'GET', '/api/reports/' + cand[0].id)).j;
  ok(stillThere.delivered === 0, 'deleting a delivery frees its reports', before);
  const fgone = await fetch(BASE + '/files/' + d.receipt_file_id, { headers: { cookie: jar.demo } });
  ok(fgone.status === 404, 'receipt attachment is removed with the delivery');

  // ---------- existing flow still works (legacy API) ----------
  const li = await call('engineer.demo', 'POST', '/api/invoices', { project_id: proj.id, vat_pct: 15, discount_pct: 0 });
  ok(li.s === 200, 'legacy create call still works');
  await call('engineer.demo', 'DELETE', '/api/invoices/' + li.j.id);

  // cleanup the invoice we created: cancel approval is blocked by ERP/tax, so leave it; clear erp to prove the reset path
  ok((await call('finance.demo', 'POST', `/api/invoices/${inv.id}/erp-clear`)).s === 200 && (await call('demo', 'GET', '/api/invoices/' + inv.id)).j.erp_transferred_at == null, 'ERP transfer can be cleared');

  console.log(`\nC2 e2e: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
