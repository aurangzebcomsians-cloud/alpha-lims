'use strict';
// Printable / PDF-able documents (use the browser's Print > Save as PDF).
const QRCode = require('qrcode');
const { q, getSetting } = require('./db');
const { HttpError } = require('./auth');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const d = (s) => (s ? esc(String(s).slice(0, 10)) : '—');
const dt = (s) => (s ? esc(String(s).slice(0, 16)) : '');

function qrSvg(text, size = 110) {
  const m = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules;
  const n = m.size, cells = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m.get(x, y)) cells.push(`M${x + 2},${y + 2}h1v1h-1z`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 4} ${n + 4}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${cells.join('')}" fill="#111"/></svg>`;
}
const origin = (req) => `${req.protocol}://${req.get('host')}`;

const CSS = `
*{box-sizing:border-box}body{font:13px/1.5 "Helvetica Neue",Arial,sans-serif;color:#1a1f2b;margin:0;background:#eef0f4}
.bar{position:sticky;top:0;background:#1a2540;color:#fff;padding:10px 20px;display:flex;gap:12px;align-items:center;z-index:2}
.bar button,.bar a{background:#e8832a;color:#fff;border:0;border-radius:6px;padding:7px 14px;font:600 13px inherit;cursor:pointer;text-decoration:none}
.bar span{opacity:.75;font-size:12px}
.page{width:210mm;min-height:297mm;margin:18px auto;background:#fff;padding:16mm 15mm;box-shadow:0 2px 14px rgba(0,0,0,.15);position:relative}
.hd{display:flex;justify-content:space-between;gap:20px;border-bottom:3px solid #1a2540;padding-bottom:12px;margin-bottom:14px}
.brand{display:flex;gap:12px;align-items:center}.logo{width:46px;height:46px;border-radius:10px;background:#1a2540;color:#fff;font:700 28px/46px Georgia,serif;text-align:center}
.brand h1{margin:0;font-size:20px;letter-spacing:.5px}.brand p{margin:0;color:#5b6577;font-size:11px}
.doc{text-align:right}.doc h2{margin:0;font-size:20px;color:#1a2540;text-transform:uppercase;letter-spacing:1px}.doc .no{font:700 15px monospace}
table{border-collapse:collapse;width:100%}th,td{padding:6px 8px;text-align:left;vertical-align:top}
.meta td{padding:3px 8px 3px 0;font-size:12.5px}.meta td:nth-child(odd){color:#5b6577;width:18%}
.items{margin-top:10px;font-size:12px}.items th{background:#1a2540;color:#fff;font-size:11px;text-transform:uppercase;letter-spacing:.4px}
.items td{border-bottom:1px solid #dfe3ea}.items tr.grp td{background:#eef2fa;font-weight:700;color:#1a2540;border-top:1px solid #b9c3d8}
.r{text-align:right}.c{text-align:center}.tot{margin-left:auto;width:290px;margin-top:10px}.tot td{padding:4px 8px}.tot tr.g td{font-weight:700;font-size:14px;border-top:2px solid #1a2540}
h3{font-size:12px;text-transform:uppercase;letter-spacing:.6px;color:#5b6577;margin:18px 0 6px}
.cond{white-space:pre-wrap;font-size:12px;border:1px solid #dfe3ea;border-radius:6px;padding:8px 10px;background:#fafbfd}
.sign{display:flex;gap:14px;margin-top:26px}.sign div{flex:1;border-top:1px solid #1a2540;padding-top:5px;font-size:11.5px;min-height:62px}.sign b{display:block;font-size:12px}
.stamp{color:#1a7f4b;font-weight:700}.wm{position:absolute;top:44%;left:50%;transform:translate(-50%,-50%) rotate(-28deg);font:800 90px Arial;color:rgba(200,40,40,.10);pointer-events:none;letter-spacing:8px}
.foot{margin-top:24px;padding-top:8px;border-top:1px solid #dfe3ea;font-size:10.5px;color:#7a8497;display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
@media print{body{background:#fff}.bar{display:none}.page{margin:0;box-shadow:none;width:auto;min-height:0;padding:0}@page{size:A4;margin:14mm}}`;

const company = () => ({ name: getSetting('company_name', 'Alpha Geophysical Services'), name_ar: getSetting('company_name_ar', ''), address: getSetting('company_address', ''), phone: getSetting('company_phone', ''), email: getSetting('company_email', ''), website: getSetting('company_website', ''), vat: getSetting('company_vat', ''), cr: getSetting('company_cr', '') });

function shell(title, docTitle, docNo, body, { watermark, foot, noHeader } = {}) {
  const c = company();
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>${CSS}</style></head><body>
<div class="bar"><button onclick="window.print()">Print / Save as PDF</button><span>${esc(title)}</span></div>
<div class="page">${watermark ? `<div class="wm">${esc(watermark)}</div>` : ''}
${noHeader ? '' : `<div class="hd"><div class="brand"><div class="logo">α</div><div><h1>${esc(c.name)}</h1>${c.name_ar ? `<div dir="rtl" style="font-weight:700;color:#1a2540">${esc(c.name_ar)}</div>` : ''}<p>${esc(c.address)}<br>${esc(c.phone)} ${c.email ? '· ' + esc(c.email) : ''}${c.website ? ' · ' + esc(c.website) : ''}${c.vat ? '<br>VAT No. ' + esc(c.vat) : ''}${c.cr ? (c.vat ? ' · ' : '<br>') + 'CR No. ' + esc(c.cr) : ''}</p></div></div>
<div class="doc"><h2>${esc(docTitle)}</h2><div class="no">${esc(docNo)}</div></div></div>`}
${body}
<div class="foot"><span>Generated by Alpha · ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC</span>${foot || ''}</div></div></body></html>`;
}
const stamps = (rows) => `<div class="sign">${rows.map(([role, who, when]) => `<div><b>${esc(role)}</b>${who ? `<span class="stamp">${esc(who)}</span><br>${dt(when)}` : '<span style="color:#9aa3b4">— pending —</span>'}</div>`).join('')}</div>`;
const metaTable = (pairs) => {
  let h = '<table class="meta">';
  for (let i = 0; i < pairs.length; i += 2) h += `<tr><td>${esc(pairs[i][0])}</td><td>${pairs[i][1]}</td>${pairs[i + 1] ? `<td>${esc(pairs[i + 1][0])}</td><td>${pairs[i + 1][1]}</td>` : '<td></td><td></td>'}</tr>`;
  return h + '</table>';
};
const partyBlock = (projectId) => q.get(`SELECT p.name pname, p.code pcode, p.customer_ref, p.location, c.name cname, c.arabic_name, c.address_block, c.city, c.country, c.tax_no, c.code ccode FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?`, projectId);

const nl = (t) => esc(t).replace(/\n/g, '<br>');
const fill = (t, vars) => String(t || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
const LINE_CSS = `<style>.pr-info{width:100%;border:1px solid #cfd6e4;border-collapse:collapse;margin-bottom:10px}.pr-info td{border:1px solid #dfe3ea;padding:5px 9px;font-size:12px;vertical-align:top}.pr-info td.k{background:#f3f5fa;color:#5b6577;font-size:10.5px;text-transform:uppercase;letter-spacing:.5px;width:19%;white-space:nowrap}
.pr-to{font-size:12.5px;line-height:1.5}.pr-to b{font-size:13.5px}.pr-sub td{background:#f6f8fc;font-weight:700;border-top:1px solid #b9c3d8}.pr-blk{border:1px solid #cfd6e4;border-radius:4px;margin-top:14px;page-break-inside:avoid}.pr-blk div.row{display:flex;border-bottom:1px solid #dfe3ea}.pr-blk div.row:last-child{border:0}
.pr-blk .k{width:150px;flex:none;background:#f3f5fa;padding:7px 10px;font-size:10.5px;text-transform:uppercase;letter-spacing:.5px;color:#5b6577;font-weight:700}.pr-blk .v{padding:7px 10px;font-size:12px;white-space:pre-wrap;flex:1}.pr-sig{margin-top:30px;font-size:12.5px}.pr-sig .line{margin-top:44px;border-top:1px solid #1a2540;width:260px;padding-top:4px;font-weight:700}
.pr-tot td{padding:4px 8px;font-size:12.5px}.pr-tot tr.nt td{border-top:1px solid #b9c3d8;font-weight:600}.pr-intro{font-size:12.5px;margin:12px 0 8px}.mut{color:#6b7587;font-size:10.8px}tr{page-break-inside:avoid}</style>`;
const DISC = { Geophysical: 'geophysical investigation', Geotechnical: 'geotechnical investigation', 'Materials Testing': 'materials testing' };

function renderQuotation(id) {
  const x = q.get(`SELECT x.*, e.first_name || ' ' || e.last_name signer, e.title signer_title, k.name contact, k.job_title contact_title, k.mobile contact_mobile, k.email contact_email FROM quotations x LEFT JOIN employees e ON e.id=x.signed_by LEFT JOIN contacts k ON k.id=x.contact_id WHERE x.id=?`, id);
  if (!x) throw new HttpError(404, 'Quotation not found');
  const p = partyBlock(x.project_id);
  const cat = q.get('SELECT * FROM quote_categories WHERE name=?', x.category);
  const co = company();
  const lines = q.all('SELECT * FROM quotation_lines WHERE quotation_id=? ORDER BY sort, id', id);
  const alt = !!x.use_alt_form;
  // groups in order of first appearance; lines flagged "no group" (or the alternative form) go into one untitled table
  const groups = new Map();
  for (const l of lines) { const key = alt || l.no_group ? '' : l.service_group || ''; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(l); }
  const accounted = (l) => !l.included && !l.price_only && l.accounted !== 0;
  let n = 0, rows = '';
  for (const [g, list] of groups) {
    if (g) rows += `<tr class="grp"><td colspan="6">${esc(g)}</td></tr>`;
    let sub = 0;
    for (const l of list) {
      n++;
      const total = l.included ? 'Included' : l.price_only ? 'Price only' : l.accounted === 0 ? 'Optional' : money(l.line_total);
      if (accounted(l)) sub += l.line_total || 0;
      const meta = [l.method ? `Method: ${esc(l.method)}` : '', l.accreditation ? esc(l.accreditation) : '', l.borehole_depth ? `Depth: ${esc(l.borehole_depth)}` : '', l.test_limits && l.test_limits !== 'N/A' ? `Limits: ${esc(l.test_limits)}` : '', l.location && !/^in-?situ$/i.test(l.location) ? `Location: ${esc(l.location)}` : '', l.use_min && (l.min_unit_price || l.min_quantity) ? `Minimum: ${l.min_quantity ? qty(l.min_quantity) + ' ' + esc(l.unit || '') : ''}${l.min_quantity && l.min_unit_price ? ' at ' : ''}${l.min_unit_price ? money(l.min_unit_price) : ''}` : ''].filter(Boolean).join(' · ');
      rows += `<tr><td class="c">${n}</td><td>${esc(l.description)}${meta ? `<div class="mut">${meta}</div>` : ''}</td><td class="c">${esc(l.unit)}</td><td class="r">${l.price_only && !l.quantity ? 'Open' : qty(l.quantity)}</td><td class="r">${l.included ? '—' : money(l.unit_price)}</td><td class="r">${total}</td></tr>`;
    }
    if (g && !alt && list.some(accounted)) rows += `<tr class="pr-sub"><td colspan="5" class="r">Sub-total ${esc(g)}</td><td class="r">${money(sub)}</td></tr>`;
  }
  const preTax = x.subtotal - x.discount_amount;
  const approvedish = ['approved', 'confirmed', 'part_confirmed'].includes(x.status);
  const watermark = approvedish ? '' : x.status === 'declined' ? 'CANCELED DOCUMENT · REMOVE & RECREATE' : x.status === 'draft' ? 'DRAFT' : 'NOT YET APPROVED';
  const vars = { company: co.name, discipline: DISC[(cat && cat.department) || 'Geophysical'] || 'investigation' };
  const intro = fill(getSetting('q_intro', 'Dear Sir,\n\n{company} is pleased to submit this financial offer for performing the {discipline} for this proposed project. Our net fees for the required activities are indicated in the following table:'), vars);
  const closing = fill(getSetting('q_closing', 'In the event that additional information or clarifications are required, please contact our office. Thank you for your confidence in {company}; we look forward to working with you.'), vars);
  const toBlock = x.to_address ? nl(x.to_address) : `<b>${esc(p.cname)}</b><br>${esc([p.city, p.country].filter(Boolean).join('/'))}`;
  const clearances = [x.site_clearance, x.accessibility].filter(Boolean).join('\n\n');
  const prog = [x.requires_noc ? 'A No-Objection Certificate (NOC) is required before mobilization.' : '', x.start_of_work ? `Start of work: ${x.start_of_work}` : '', x.expected_start || x.expected_completion ? `Expected programme: ${x.expected_start ? d(x.expected_start) : '—'} to ${x.expected_completion ? d(x.expected_completion) : '—'}` : '', x.work_schedule ? `Work schedule: ${x.work_schedule}` : ''].filter(Boolean).join('\n');
  const blk = (k, v) => (v ? `<div class="row"><div class="k">${k}</div><div class="v">${esc(v)}</div></div>` : '');
  const blkRows = [blk('Conditions', x.conditions), blk('Scope of work', x.scope), blk('Clearances', clearances), blk('Programme', prog), blk('Remarks', x.remarks), blk('Additional notes', x.add_remarks)].join('');
  const body = `${LINE_CSS}${watermark.length > 18 ? '<style>.wm{font-size:44px!important;letter-spacing:2px!important;width:88%;text-align:center}</style>' : ''}
${x.header_text ? `<div style="text-align:center;font-size:11.5px;color:#5b6577;margin-bottom:8px">${nl(x.header_text)}</div>` : ''}
<div style="display:flex;gap:10px;align-items:stretch;margin-bottom:10px"><table class="pr-info" style="flex:1.15;margin:0"><tr><td class="k">Proposal #</td><td><b>${esc(x.number)}</b> &nbsp; Rev <b>${x.rev}</b></td></tr>
<tr><td class="k">Proposal date</td><td>${d(x.quote_date)}</td></tr><tr><td class="k">Inquiry ref.</td><td>${esc([x.inquiry_via, x.inquiry_ref].filter(Boolean).join(' · ') || '—')}</td></tr>
<tr><td class="k">Validity - days</td><td>${x.validity_days}</td></tr><tr><td class="k">Terms</td><td>${esc(x.terms || '—')}${x.payment_method ? ' · ' + esc(x.payment_method) : ''}</td></tr><tr><td class="k">Subject</td><td>${esc(x.subject || '—')}</td></tr></table>
<div class="pr-info pr-to" style="flex:1;margin:0;padding:10px 12px"><div class="mut" style="text-transform:uppercase;letter-spacing:.5px">Proposed to</div>${toBlock}<div class="mut" style="margin-top:10px;text-transform:uppercase;letter-spacing:.5px">Project</div><b style="font-size:12.5px">${esc(x.project_details || p.pname)}</b><div class="mut">${esc(p.pcode)}${p.customer_ref ? ' · ' + esc(p.customer_ref) : ''}</div></div></div>
<table class="pr-info"><tr><td class="k">Contact person</td><td>${esc(x.attn_to || x.contact || '—')}</td><td class="k">Contact number</td><td>${esc(x.contact_mobile || '—')}</td></tr><tr><td class="k">Contact title</td><td>${esc(x.attn_pos || x.contact_title || '—')}</td><td class="k">Contact e-mail</td><td>${esc(x.contact_email || '—')}</td></tr></table>
<div class="pr-intro">${nl(intro)}</div>
<table class="items"><thead><tr><th class="c" style="width:34px">#</th><th>Description</th><th class="c" style="width:56px">Unit</th><th class="r" style="width:68px">Qty</th><th class="r" style="width:88px">Price (${esc(x.currency)})</th><th class="r" style="width:98px">Total (${esc(x.currency)})</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="c">No lines</td></tr>'}</tbody></table>
<table class="tot pr-tot"><tr><td>Total without tax</td><td class="r">${money(x.subtotal)}</td></tr>${x.discount_pct ? `<tr><td>Discount (${x.discount_pct}%)</td><td class="r">− ${money(x.discount_amount)}</td></tr><tr class="nt"><td>Net without tax</td><td class="r">${money(preTax)}</td></tr>` : ''}<tr><td>VAT (${x.vat_pct}%)</td><td class="r">${money(x.tax_amount)}</td></tr><tr class="g"><td>Total with tax (${esc(x.currency)})</td><td class="r">${money(x.total)}</td></tr></table>
${blkRows ? `<div class="pr-blk">${blkRows}</div>` : ''}
<p class="pr-intro" style="margin-top:16px">${nl(closing)}</p>
<div class="pr-sig">Yours faithfully,<div class="line">${esc(x.signer || co.name)}</div><div>${esc(x.signer_title || '')}${x.signer_title ? ' · ' : ''}${esc(co.name)}</div></div>
${stamps([['Prepared by', x.created_by, x.created_at], ['Checked by', x.checked_by, x.checked_at], ['Approved by', x.approved_by, x.approved_at]])}
${x.footer_text ? `<div style="margin-top:14px;text-align:center;font-size:10.5px;color:#7a8497">${nl(x.footer_text)}</div>` : ''}`;
  return shell(`Quotation ${x.number}`, x.category || 'Proposal for Geophysical', `${x.number} · Rev ${x.rev}`, body, { watermark });
}

function renderConfirmation(id) {
  const c = q.get('SELECT cf.*, k.name contact, k.job_title contact_title, x.number qnumber, x.rev qrev, x.quote_date qdate FROM confirmations cf LEFT JOIN contacts k ON k.id=cf.contact_id LEFT JOIN quotations x ON x.id=cf.quotation_id WHERE cf.id=?', id);
  if (!c) throw new HttpError(404, 'Confirmation not found');
  const p = partyBlock(c.project_id);
  const lines = q.all('SELECT * FROM confirmation_lines WHERE confirmation_id=? ORDER BY sort, id', id);
  const showPrices = c.show_prices !== 0, showMethods = c.show_methods !== 0, showDepth = !!c.show_depth;
  const cur = c.currency || 'SAR';
  const rows = lines.map((l, i) => {
    const meta = [showMethods && l.method ? `Method: ${esc(l.method)}` : '', showDepth && l.borehole_depth ? `Depth: ${esc(l.borehole_depth)}` : '', l.test_limits && l.test_limits !== 'N/A' ? `Limits: ${esc(l.test_limits)}` : '', l.other_condition ? esc(l.other_condition) : ''].filter(Boolean).join(' · ');
    return `<tr><td class="c">${i + 1}</td><td>${esc(l.description)}${meta ? `<div class="mut">${meta}</div>` : ''}</td><td class="c">${esc(l.unit)}</td><td class="r">${l.open_qty || l.quantity == null ? 'Open' : qty(l.quantity)}</td>${showPrices ? `<td class="r">${l.included ? '—' : money(l.unit_price)}</td><td class="r">${l.included ? 'Included' : l.open_qty ? '—' : money(l.unit_price * (l.quantity || 0))}</td>` : ''}</tr>`;
  }).join('');
  const body = `${LINE_CSS}
<table class="pr-info"><tr><td class="k">Confirmation #</td><td><b>${esc(c.number)}</b></td><td class="k">Date confirmed</td><td>${d(c.conf_date)}</td></tr>
<tr><td class="k">Source</td><td>${esc(c.conf_source || (c.kind === 'direct' ? 'Authorization' : 'Confirmed Quote'))}</td><td class="k">Confirmation ref.</td><td>${esc(c.conf_ref || [c.po_number, c.contract_no, c.email_ref].filter(Boolean).join(' / ') || '—')}${c.ref_date ? ` <span class="mut">(${d(c.ref_date)})</span>` : ''}</td></tr>
<tr><td class="k">Quotation</td><td>${c.qnumber ? `${esc(c.qnumber)} Rev ${c.qrev} <span class="mut">(${d(c.qdate)})</span>` : '—'}</td><td class="k">${c.receipt_no ? 'Receipt no. / date' : 'Authorization'}</td><td>${c.receipt_no ? `${esc(c.receipt_no)}${c.receipt_date ? ' · ' + d(c.receipt_date) : ''}` : esc(c.authorization || '—')}</td></tr>
<tr><td class="k">Customer</td><td>${esc(p.cname)}</td><td class="k">Project</td><td>${esc(c.project_details || p.pname)} <span class="mut">(${esc(p.pcode)})</span></td></tr>
<tr><td class="k">Contact</td><td>${esc(c.attn_to || c.contact || '—')}${c.attn_pos || c.contact_title ? ` <span class="mut">${esc(c.attn_pos || c.contact_title)}</span>` : ''}</td><td class="k">Payment terms</td><td>${esc(c.terms || c.payment_method || '—')} <span class="mut">· duration ${c.duration_days || 60} days</span></td></tr>
${c.subject || c.sample_desc ? `<tr><td class="k">Subject</td><td>${esc(c.subject || '—')}</td><td class="k">Sample description</td><td>${esc(c.sample_desc || '—')}</td></tr>` : ''}</table>
<table class="items"><thead><tr><th class="c" style="width:34px">#</th><th>Confirmed service</th><th class="c" style="width:56px">Unit</th><th class="r" style="width:76px">Qty</th>${showPrices ? `<th class="r" style="width:88px">Price (${esc(cur)})</th><th class="r" style="width:98px">Total (${esc(cur)})</th>` : ''}</tr></thead><tbody>${rows}</tbody></table>
${showPrices ? `<table class="tot pr-tot"><tr><td>Total without tax</td><td class="r">${money(c.subtotal || c.total)}</td></tr>${c.discount_pct ? `<tr><td>Discount (${c.discount_pct}%)</td><td class="r">− ${money(c.discount_amount)}</td></tr>` : ''}<tr><td>Sales tax (${c.sales_tax ?? 15}%)</td><td class="r">${money(c.tax_amount)}</td></tr><tr class="g"><td>Total with tax (${esc(cur)})</td><td class="r">${money(c.grand_total || c.total)}</td></tr></table>` : ''}
<div class="pr-blk">${blkc('Basis of work', c.use_exact === 0 ? 'The confirmed services are the basis of the work; additional services may be added by the laboratory on request.' : 'Only the services and quantities listed above may be registered for work. Any additional service or any quantity above the confirmed amount needs a variation order.')}${blkc('Remarks', c.remarks)}</div>
${stamps([['Entered by', c.created_by, c.created_at], ['Contract review approved by', c.approved_by, c.approved_at]])}`;
  return shell(`Confirmation ${c.number}`, 'Order confirmation', c.number, body, { watermark: c.status === 'approved' ? '' : 'NOT REVIEWED' });
}
const blkc = (k, v) => (v ? `<div class="row"><div class="k">${k}</div><div class="v">${esc(v)}</div></div>` : '');

// ---------- invoice / bill of quantity (bilingual EN/AR) and delivery receipt: area C2 ----------
const XF = () => require('./x-finance');
const IVCSS = `<style>
.iv-title{display:flex;justify-content:space-between;align-items:center;gap:16px;border:2px solid #1a2540;border-radius:8px;padding:8px 14px;margin-bottom:10px}
.iv-title h2{margin:0;font-size:19px;letter-spacing:1px;text-transform:uppercase;color:#1a2540}.iv-title .ar{font:700 20px/1.2 "Segoe UI",Tahoma,Arial,sans-serif;direction:rtl;color:#1a2540}
.iv-title .sub{font-size:11px;color:#5b6577;margin-top:2px}.iv-qr{text-align:center;font-size:9.5px;color:#5b6577}
.iv-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:0;border:1px solid #cfd6e4;border-radius:6px;overflow:hidden;margin-bottom:10px}
.iv-grid>div{padding:5px 9px;border-bottom:1px solid #e6eaf1;border-right:1px solid #e6eaf1;min-height:42px}.iv-grid>div:nth-child(3n){border-right:0}.iv-grid>div:nth-last-child(-n+3){border-bottom:0}
.iv-grid small,.iv-two small{display:flex;justify-content:space-between;gap:6px;color:#6b7587;font-size:9.5px;text-transform:uppercase;letter-spacing:.3px}.iv-grid small i,.iv-two small i,.iv-t th i{font-style:normal;direction:rtl;text-transform:none;font-family:"Segoe UI",Tahoma,Arial,sans-serif;letter-spacing:0}
.iv-grid b{display:block;font-size:12px;word-break:break-word}
.iv-two{display:grid;grid-template-columns:1.2fr 1fr;gap:10px;margin-bottom:10px}.iv-two>div{border:1px solid #cfd6e4;border-radius:6px;padding:7px 10px}.iv-two b{font-size:13px}
.iv-two p{margin:2px 0;font-size:11.5px}
.iv-t{margin-top:4px;font-size:11px}.iv-t th{background:#1a2540;color:#fff;font-size:9.5px;text-transform:uppercase;letter-spacing:.3px;padding:5px 6px;vertical-align:bottom}.iv-t th i{display:block;font-size:9.5px;opacity:.85}.iv-t td{border-bottom:1px solid #dfe3ea;padding:5px 6px}
.iv-tot{margin-left:auto;width:340px;margin-top:10px;font-size:12px}.iv-tot td{padding:3px 8px}.iv-tot td:last-child{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.iv-tot i{font-style:normal;direction:rtl;font-family:"Segoe UI",Tahoma,Arial,sans-serif;color:#5b6577;font-size:11px;margin-left:8px}
.iv-tot tr.g td{font-weight:700;font-size:13.5px;border-top:2px solid #1a2540}.iv-tot tr.n td{font-weight:700;background:#eef2fa}
.iv-note{font-size:11px;border:1px solid #dfe3ea;border-radius:6px;padding:6px 9px;background:#fafbfd;white-space:pre-wrap;margin-top:6px}
.dv-sig{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:18px}.dv-sig>div{border:1px solid #1a2540;border-radius:6px;padding:8px 10px;min-height:128px;position:relative}.dv-sig small{color:#6b7587;font-size:9.5px;text-transform:uppercase;letter-spacing:.3px;display:block;margin-top:5px}.dv-sig b{font-size:13px}
.dv-sig .sg{position:absolute;left:10px;right:10px;bottom:8px;border-top:1px solid #1a2540;padding-top:3px;font-size:10px;color:#5b6577;text-align:center}
.dv-bar{text-align:center;margin-top:16px;font:11px monospace;letter-spacing:2px}
</style>`;
const bl = (en, ar) => `<small>${esc(en)}<i>${esc(ar)}</i></small>`;
const cell = (en, ar, v) => `<div>${bl(en, ar)}<b>${v == null || v === '' ? '—' : v}</b></div>`;

function renderInvoice(id) {
  const X = XF();
  const v = q.get(`${X.ISEL} WHERE v.id=?`, id);
  if (!v) throw new HttpError(404, 'Invoice not found');
  const p = partyBlock(v.project_id);
  const proj = q.get('SELECT COALESCE(pi_number, internal_ref, customer_ref) pnumber FROM projects WHERE id=?', v.project_id) || {};
  const lines = X.invoiceLines(id);
  const co = company();
  const bank = v.bank_details || getSetting('bank_details', '');
  const cr = getSetting('company_cr', ''), nameAr = getSetting('company_name_ar', '');
  const isTax = !!v.tax_invoice;
  const cur = esc(v.currency || 'SAR');
  const orders = [...new Set(lines.map((l) => l.order_number).filter(Boolean))].join(', ');
  const confs = [...new Set(lines.map((l) => l.confirmation_no).filter(Boolean))].join(', ');
  const nfiles = q.get("SELECT COUNT(*) c FROM files WHERE entity='invoice' AND entity_id=?", id).c;
  const rows = lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td style="white-space:nowrap">${esc(l.order_number || '—')}</td><td style="white-space:nowrap">${esc(l.report_no || '—')}</td><td style="white-space:nowrap">${esc(l.delivery_no || 'N/A')}</td><td>${esc(l.description)}${l.remarks ? `<div style="color:#6b7587;font-size:10px">${esc(l.remarks)}</div>` : ''}</td><td>${esc(l.performed_by_name || '—')}</td><td class="c">${esc(l.unit || '')}</td><td class="r">${qty(l.quantity)}</td><td class="r">${money(l.unit_price)}</td><td class="r">${money(l.line_total)}</td></tr>`).join('');
  const fin = X.financials(v);
  const ts = (v.tax_invoice_at || v.approved_at || v.created_at || '').replace(' ', 'T').slice(0, 19) + 'Z';
  const qrText = isTax ? X.zatcaTlv(nameAr || co.name, co.vat, ts, v.total, v.tax_amount) : `BOQ|${v.number}|${v.inv_date}|${Number(v.total).toFixed(2)}|${co.name}`;
  const T = (en, ar, val, cls = '') => `<tr class="${cls}"><td>${esc(en)}<i>${esc(ar)}</i></td><td>${val}</td></tr>`;
  const body = `${IVCSS}
<div class="iv-title"><div><h2>${isTax ? 'Tax invoice' : 'Bill of quantity'}</h2><div class="ar">${isTax ? 'فاتورة ضريبية' : 'جدول الكميات'}</div>
<div class="sub">${isTax ? `Tax invoice according to ZATCA e-invoicing rules · BoQ ${esc(v.number)}` : `Technical bill of quantity · ${v.status === 'approved' ? 'approved by finance' : 'draft, pending finance approval'}`}${v.advance ? ' · ADVANCE' : ''}${v.monthly_invoice ? ' · MONTHLY' : ''}</div></div>
<div class="iv-qr">${qrSvg(qrText, 92)}<div>${isTax ? 'ZATCA QR' : 'Document QR'}</div></div></div>
<div class="iv-grid">
${cell('Seller name', 'اسم البائع', esc(nameAr ? `${co.name} / ${nameAr}` : co.name))}${cell('V.A.T. registration no.', 'الرقم الضريبي', esc(co.vat))}${cell('Commercial registration no.', 'السجل التجاري', esc(cr))}
${cell('Invoice #', 'رقم الفاتورة', esc(isTax ? v.tax_invoice_no : v.number))}${cell('Invoice date', 'تاريخ الفاتورة', d(v.inv_date))}${cell('Batch #', 'رقم الدفعة', esc(v.batch_no))}
${cell('Due date', 'تاريخ الاستحقاق', d(v.due_date))}${cell('Delivery date', 'تاريخ التسليم', v.delivery_date ? d(v.delivery_date) : '')}${cell('Order #', 'رقم الطلب', esc(orders))}
${cell('Attachment', 'المرفقات', nfiles ? nfiles + ' file(s)' : 'None')}${cell('Contact', 'جهة الاتصال', esc(v.attn_to || v.contact_name))}${cell('Contact title', 'المسمى الوظيفي', esc(v.attn_pos || v.contact_title))}
${cell('Project', 'المشروع', esc(p.pname))}${cell('Project #', 'رقم المشروع', esc(proj.pnumber || p.pcode))}${cell('Confirmation', 'التأكيد', esc(confs || v.contract_no || v.customer_po))}
</div>
<div class="iv-two"><div>${bl('Bill to', 'فاتورة إلى')}<b>${esc(p.cname)}</b>${p.arabic_name ? `<p dir="rtl">${esc(p.arabic_name)}</p>` : ''}<p>${esc([p.address_block, [p.city, p.country].filter(Boolean).join('/')].filter(Boolean).join(', '))}</p>${v.contact_email ? `<p>E-mail: ${esc(v.contact_email)}</p>` : ''}<p>Customer V.A.T. No.: <b style="font-size:11.5px">${esc(p.tax_no || '—')}</b></p></div>
<div>${bl('Terms', 'الشروط')}<p>Payment terms: <b style="font-size:11.5px">${esc(v.terms)}</b></p><p>Payment method: <b style="font-size:11.5px">${esc(v.payment_method)}</b></p><p>Currency: <b style="font-size:11.5px">${cur}</b></p>${v.custom_ref ? `<p>Reference: <b style="font-size:11.5px">${esc(v.custom_ref)}</b></p>` : ''}${v.invoice_period ? `<p>Period: <b style="font-size:11.5px">${esc(v.invoice_period)}</b></p>` : ''}</div></div>
<table class="iv-t"><thead><tr><th class="c">#</th><th>Order #<i>رقم الطلب</i></th><th>Report #<i>رقم التقرير</i></th><th>Delivery #<i>رقم التسليم</i></th><th>Description<i>الوصف</i></th><th>Performed by<i>نفذ بواسطة</i></th><th class="c">Unit<i>الوحدة</i></th><th class="r">Qty<i>الكمية</i></th><th class="r">Price (${cur})<i>السعر</i></th><th class="r">Amount (${cur})<i>المبلغ</i></th></tr></thead><tbody>${rows || '<tr><td colspan="10" style="color:#9aa3b4">No lines yet</td></tr>'}</tbody></table>
<table class="iv-tot">${T('Total lines', 'إجمالي البنود', money(fin.total_lines))}${fin.discount_amount ? T(`Discount (${fin.discount_pct}%)`, 'الخصم', '− ' + money(fin.discount_amount)) : ''}${fin.discount_amount ? T('Total after discount', 'الإجمالي بعد الخصم', money(fin.total_after_discount)) : ''}${T(`V.A.T. (${fin.vat_rate}%)${v.vat_type && v.vat_type !== 'Local' ? ' · ' + esc(v.vat_type) : ''}`, 'ضريبة القيمة المضافة', money(fin.tax_amount))}${T(`Total (${v.currency || 'SAR'})`, 'الإجمالي شامل الضريبة', money(fin.grand_total), 'g')}${fin.retention_amount ? T(`Retention (${fin.retention_pct}%) held`, 'المحتجزات', '− ' + money(fin.retention_amount)) : ''}${v.advance && fin.dp_amount ? T(`Down payment due (${v.dp_percent || 0}%)`, 'الدفعة المقدمة', money(fin.dp_amount)) : ''}${fin.retention_amount || (v.advance && fin.dp_amount) ? T('Net amount due', 'صافي المبلغ المستحق', money(fin.net_due), 'n') : ''}</table>
${v.remarks ? `<h3>Remarks · ملاحظات</h3><div class="iv-note">${esc(v.remarks)}</div>` : ''}
${bank || v.payment_instructions ? `<h3>Bank details &amp; payment instructions · بيانات الحساب وتعليمات الدفع</h3><div class="iv-note">${esc([bank, v.payment_instructions].filter(Boolean).join('\n\n'))}</div>` : ''}
${stamps([['Prepared by', v.created_by, v.created_at], ['Finance approval', v.approved_by, v.approved_at], ...(isTax ? [['Tax invoice issued', v.tax_invoice_no, v.tax_invoice_at]] : [])])}`;
  return shell(isTax ? `Tax invoice ${v.tax_invoice_no}` : `Bill of quantity ${v.number}`, isTax ? 'Tax invoice' : 'Bill of quantity', isTax ? `${v.tax_invoice_no} (BoQ ${v.number})` : v.number, body, { watermark: v.status !== 'approved' ? 'DRAFT' : '' });
}

function renderDelivery(id) {
  const X = XF();
  const dl = X.deliveryDoc(id);
  const rows = dl.lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td>${esc(l.order_number)}</td><td>${esc(l.number)}</td><td>${d(l.report_date)}</td><td>${esc(l.description || l.title)}</td></tr>`).join('');
  const body = `${IVCSS}
<div class="iv-title"><div><h2>Delivery receipt</h2><div class="ar">إيصال تسليم</div><div class="sub">Official delivery of approved report(s) · signed copy is kept as evidence</div></div><div class="iv-qr" style="font:700 15px monospace;color:#1a2540">${esc(dl.number)}<div style="font:10px Arial">${d(dl.delivery_date)}</div></div></div>
<div class="iv-grid">
${cell('Delivery #', 'رقم التسليم', esc(dl.number))}${cell('Delivery date', 'تاريخ التسليم', d(dl.delivery_date))}${cell('Department', 'القسم', esc(dl.department))}
${cell('Delivery for', 'التسليم إلى', `${esc(dl.cname)}${dl.address ? `<div style="font-weight:400;font-size:11px">${esc(dl.address)}</div>` : ''}${dl.contact_email ? `<div style="font-weight:400;font-size:11px">E-mail: ${esc(dl.contact_email)}</div>` : ''}`)}${cell('Contact person', 'جهة الاتصال', esc(dl.contact))}${cell('Contact title', 'المسمى الوظيفي', esc(dl.contact_title))}
${cell('Project', 'المشروع', esc(dl.pname))}${cell('Project number', 'رقم المشروع', esc(dl.pnumber || dl.pcode))}${cell('Project location', 'موقع المشروع', esc(dl.plocation))}
${cell('Prepared by', 'أعد بواسطة', esc(dl.prepared_by_name))}${cell('Delivery method', 'طريقة التسليم', esc(dl.method))}${cell('Tracking / reference', 'رقم التتبع', esc(dl.tracking_ref))}
</div>
<table class="iv-t"><thead><tr><th class="c">#</th><th>Order #<i>رقم الطلب</i></th><th>Report #<i>رقم التقرير</i></th><th>Report date<i>تاريخ التقرير</i></th><th>Description<i>الوصف</i></th></tr></thead><tbody>${rows || '<tr><td colspan="5" style="color:#9aa3b4">No reports on this delivery</td></tr>'}</tbody></table>
<p style="margin-top:14px;font-size:11.5px">The customer confirms receipt of the above report(s) in good condition. · يقر العميل باستلام التقرير/التقارير أعلاه بحالة جيدة.</p>
<div class="dv-sig"><div><small>Delivered by · سلم بواسطة</small><b>${esc(dl.delivered_by_name || '')}</b><small>Date · التاريخ</small><b>${d(dl.delivery_date)}</b><div class="sg">Delivered By Signature</div></div>
<div><small>Received by · استلم بواسطة</small><b>${esc(dl.received_by || '')}</b><small>Date · التاريخ</small><b>${dl.date_received ? d(dl.date_received) : ''}</b><div class="sg">Received By Signature · stamp</div></div></div>
<div class="dv-bar">${X.code39Svg(dl.number, 40, 1.5)}<br>${esc(dl.number)}</div>`;
  return shell(`Delivery receipt ${dl.number}`, 'Delivery receipt', dl.number, body, { watermark: dl.status === 'approved' ? '' : 'UNSIGNED' });
}

const fullName = (u) => (u ? (q.get('SELECT full_name FROM users WHERE username=?', u) || {}).full_name || u : '');
const REPORT_LABEL = { created: 'Draft', submitted: 'Submitted: checking required', checked: 'Checked: approval required', approved: 'Approved', declined: 'Declined' };
function approvalStamp(r) {
  const c = company(), short = String(c.name || 'Alpha').split(/\s+/).slice(0, 2).join(' ').toUpperCase().slice(0, 18);
  const date = String(r.approved_at || '').slice(0, 10);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="124" height="124" viewBox="0 0 124 124" style="transform:rotate(-8deg)"><circle cx="62" cy="62" r="58" fill="none" stroke="#1a7f4b" stroke-width="3"/><circle cx="62" cy="62" r="49" fill="none" stroke="#1a7f4b" stroke-width="1"/>
<text x="62" y="40" text-anchor="middle" font-family="Arial" font-size="9" font-weight="700" fill="#1a7f4b">${esc(short)}</text><text x="62" y="68" text-anchor="middle" font-family="Arial" font-size="17" font-weight="800" fill="#1a7f4b">APPROVED</text>
<text x="62" y="84" text-anchor="middle" font-family="Arial" font-size="9" fill="#1a7f4b">${esc(date)}</text><text x="62" y="97" text-anchor="middle" font-family="Arial" font-size="7.5" fill="#1a7f4b">${esc(r.number)}</text></svg>`;
}
function reportParts(id, req) {
  const r = q.get(`SELECT r.*, i.description, i.service_group, i.unit, i.actual_qty, i.actual_start, i.actual_end, e.first_name || ' ' || e.last_name performer, o.number order_number, o.order_date, o.rfi_wir
    FROM reports r JOIN order_items i ON i.id=r.item_id JOIN orders o ON o.id=r.order_id LEFT JOIN employees e ON e.id=i.performed_by WHERE r.id=?`, id);
  if (!r) throw new HttpError(404, 'Report not found');
  const p = partyBlock(r.project_id);
  const verify = `${origin(req)}/verify/${r.token}`;
  const svc = q.get('SELECT s.method FROM order_items i LEFT JOIN services s ON s.id=i.service_id WHERE i.id=?', r.item_id);
  const approved = r.status === 'approved';
  const sign = r.hide_signatory ? '' : approved
    ? `<div style="display:flex;gap:18px;align-items:center;margin-top:26px;border-top:1px solid #1a2540;padding-top:10px">${approvalStamp(r)}
<div style="flex:1;font-size:12px;line-height:1.7"><div><b>Prepared by:</b> ${esc(fullName(r.created_by))} <span style="color:#7a8497">(${esc(r.created_by)}) ${dt(r.created_at)}</span></div>
<div><b>Checked by:</b> <span class="stamp">${esc(fullName(r.checked_by))}</span> <span style="color:#7a8497">(${esc(r.checked_by || '')}) ${dt(r.checked_at)}</span></div>
<div><b>Approved by:</b> <span class="stamp">${esc(fullName(r.approved_by))}</span> <span style="color:#7a8497">(${esc(r.approved_by || '')}) ${dt(r.approved_at)}</span></div></div>
<div style="text-align:center">${qrSvg(verify, 96)}<div style="font-size:9.5px;color:#5b6577">Scan to verify</div></div></div>`
    : stamps([['Prepared by', fullName(r.created_by), r.created_at], ['Checked by', fullName(r.checked_by), r.checked_at], ['Approved by', fullName(r.approved_by), r.approved_at]]);
  const inner = `${metaTable([
    ['Report no.', esc(r.number)], ['Report date', d(r.report_date)],
    ['Customer', esc(p.cname)], ['Project', esc(p.pname)],
    ['Order no.', esc(r.order_number)], ['RFI / WIR', esc(r.rfi_wir || '—')],
    ['Survey', esc(r.description)], ['Method', esc(svc?.method || r.service_group)],
    ['Survey period', `${d(r.actual_start)} → ${d(r.actual_end)}`], ['Quantity surveyed', `${qty(r.actual_qty)} ${esc(r.unit || '')}`],
    ['Performed by', esc(r.performer || '—')], ['Result', esc(r.pass_fail || '—')],
    ['Status', esc(REPORT_LABEL[r.status] || r.status)], ['Title', esc(r.title || '')],
  ])}
<h3>Summary of findings</h3><div class="cond" style="min-height:120px">${esc(r.summary || 'The detailed combined report is attached to the record in the Alpha file archive.')}</div>${equipBlock(r.item_id)}${dataBlock(r.item_id)}
${sign}
<div style="height:30mm"></div>
<div style="text-align:center;font-size:10.5px;letter-spacing:.3px;color:${approved ? '#1a7f4b' : '#9aa3b4'};font-weight:700">${approved ? '*** The PDF document is electronically generated and digitally signed ***' : '*** Not approved: this copy is not valid for issue ***'}</div>`;
  return { r, inner, verify, approved };
}
function renderReport(id, req) {
  const { r, inner, verify, approved } = reportParts(id, req);
  return shell(`Report ${r.number}`, 'Geophysical report', r.number, inner, { watermark: approved ? '' : 'NOT APPROVED', noHeader: !!r.hide_header, foot: `<div style="text-align:right">${qrSvg(verify, 92)}<div>Scan to verify</div></div>` });
}
// printable binder: cover + contents + every selected approved report of an order
function renderBinder(orderId, req) {
  const o = q.get('SELECT o.*, p.name project, p.code pcode, c.name customer FROM orders o JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id WHERE o.id=?', orderId);
  if (!o) throw new HttpError(404, 'Order not found');
  const want = String(req.query.ids || '').split(',').map(Number).filter(Boolean);
  const reps = q.all("SELECT r.id, r.number, r.title, r.report_date, r.pass_fail, r.approved_by, r.approved_at FROM reports r WHERE r.order_id=? AND r.status='approved' ORDER BY r.number", orderId).filter((r) => !want.length || want.includes(r.id));
  const cover = `${metaTable([['Order', esc(o.number)], ['Order date', d(o.order_date)], ['Customer', esc(o.customer)], ['Project', `${esc(o.project)} (${esc(o.pcode)})`], ['RFI / WIR', esc(o.rfi_wir || '—')], ['Reports in binder', String(reps.length)]])}
<h3>Contents</h3>${tbl(['#', 'Report no.', 'Title', 'Report date', 'Result', 'Approved by'], reps.map((r, i) => [String(i + 1), esc(r.number), esc(r.title || ''), d(r.report_date), esc(r.pass_fail || '—'), `${esc(fullName(r.approved_by))} ${dt(r.approved_at)}`]))}
<p style="margin-top:14px;font-size:11.5px;color:#5b6577">This binder contains approved reports only. Each report carries its own approval stamp and verification QR code. Reports prepared as attached PDF/Word/Excel files are listed here and delivered as separate files.</p>`;
  const parts = reps.map((r) => { const x = reportParts(r.id, req); return `<div style="page-break-before:always"><div style="border-bottom:2px solid #1a2540;margin:0 0 10px;padding-bottom:4px;font:700 15px Arial;color:#1a2540">${esc(r.number)}</div>${x.inner}</div>`; });
  return shell(`Binder ${o.number}`, 'Report binder', o.number, cover + parts.join(''), {});
}


function renderEquipment(id, req) {
  const e = q.get('SELECT e.*, p.first_name || \' \' || p.last_name custodian_name FROM equipment e LEFT JOIN employees p ON p.id=e.custodian WHERE e.id=?', id);
  if (!e) throw new HttpError(404, 'Equipment not found');
  const c = company();
  const SIZES = { small: [60, 40, 7.2], medium: [90, 60, 9.6], large: [120, 80, 12.5] };
  const sz = SIZES[req && req.query && req.query.size] ? req.query.size : 'medium';
  const [w, hgt, fs] = SIZES[sz];
  const qr = qrSvg(`${origin(req)}/#/equipment/${e.id}|${e.asset_tag}|${e.description}|SN:${e.serial_no || ''}|Cal:${e.last_cal || ''}|Next:${e.next_cal || ''}`, 120);
  const row = (k, v) => `<tr><td class="k">${esc(k)}</td><td>${v}</td></tr>`;
  const css = `*{box-sizing:border-box}body{margin:0;background:#eef0f4;font:${fs}px/1.35 "Helvetica Neue",Arial,sans-serif;color:#111}
.bar{position:sticky;top:0;background:#1a2540;color:#fff;padding:10px 20px;display:flex;gap:10px;align-items:center;font:13px Arial;z-index:2}.bar a,.bar button{background:#e8832a;color:#fff;border:0;border-radius:6px;padding:6px 12px;font:600 12px Arial;text-decoration:none;cursor:pointer}.bar a.on{background:#fff;color:#1a2540}.bar span{opacity:.75}
.wrap{display:flex;gap:18px;flex-wrap:wrap;justify-content:center;padding:20px}.lbl{width:${w}mm;height:${hgt}mm;background:#fff;border:1.5px solid #1a2540;border-radius:2.5mm;padding:2.6mm;display:flex;flex-direction:column;gap:1.6mm;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.15);page-break-after:always;break-after:page}
.lbl:last-child{page-break-after:auto;break-after:auto}.top{display:flex;gap:2.6mm;align-items:flex-start;flex:1;min-height:0}.top svg{width:${Math.round(hgt * 0.42)}mm;height:${Math.round(hgt * 0.42)}mm;flex:none}
.co{font-weight:700;font-size:${(fs * 1.05).toFixed(1)}px;line-height:1.15}.tag{font:700 ${(fs * 1.5).toFixed(1)}px monospace;margin:.6mm 0}table{border-collapse:collapse;width:100%}td{padding:.2mm 0;vertical-align:top}td.k{color:#555;width:36%;padding-right:1mm}
.foot{border-top:.3mm solid #1a2540;padding-top:1mm;font-size:${(fs * 0.9).toFixed(1)}px;display:flex;justify-content:space-between;gap:2mm}.big{font:700 ${(fs * 1.7).toFixed(1)}px Arial}.pill{display:inline-block;border-radius:99px;padding:.3mm 2mm;color:#fff;font-weight:700;font-size:${(fs * 0.9).toFixed(1)}px}
@media print{body{background:#fff}.bar{display:none}.wrap{display:block;padding:0}.lbl{box-shadow:none;border-radius:0;margin:0}@page{size:${w}mm ${hgt}mm;margin:0}}`;
  const state = !e.next_cal ? ['No schedule', '#7a8497'] : e.next_cal < new Date().toISOString().slice(0, 10) ? ['EXPIRED', '#c0392b'] : ['IN CALIBRATION', '#1a7f4b'];
  const p1 = `<div class="lbl"><div class="top"><div>${qr}</div><div style="min-width:0"><div class="co">${esc(c.name)}</div><div class="tag">${esc(e.alt_id || e.asset_tag)}</div><span class="pill" style="background:${state[1]}">${state[0]}</span></div></div>
<table>${row('Name', `<b>${esc(e.description)}</b>`)}${row('Type', esc(e.eq_type || e.kind || '—'))}${row('Department', esc(e.department || '—'))}${row('Serial #', esc(e.serial_no || '—'))}${row('Alt. ID', esc(e.alt_id || e.asset_tag))}${row('Model #', esc(e.model || '—'))}${row('Calibrated', `<b>${d(e.last_cal)}</b>`)}</table></div>`;
  const p2 = `<div class="lbl"><div class="co">${esc(e.description)}</div><div style="font-family:monospace">${esc(e.alt_id || e.asset_tag)}${e.model ? ' · ' + esc(e.model) : ''}</div>
<div style="margin-top:1mm">Next calib.</div><div class="big">${d(e.next_cal)}</div>
<table>${row('Last calib.', d(e.last_cal))}${row('Certificate', esc(e.cal_cert_no || '—'))}${row('Maintained', d(e.last_maint))}${row('Next maint.', d(e.next_maint))}${row('Custodian', esc(e.custodian_name || '—'))}</table>
<div class="foot"><span>${esc(c.name)}</span><span>Scan the QR on the front for details</span></div></div>`;
  const link = (k, l) => `<a class="${k === sz ? 'on' : ''}" href="?size=${k}">${l}</a>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Calibration label ${esc(e.asset_tag)}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body>
<div class="bar"><button onclick="window.print()">Print label (2 pages)</button><span>Sticker size</span>${link('small', '60 x 40 mm')}${link('medium', '90 x 60 mm')}${link('large', '120 x 80 mm')}<span>Page 1 identifies the instrument, page 2 shows the next calibration and maintenance dates.</span></div>
<div class="wrap">${p1}${p2}</div></body></html>`;
}

function equipBlock(itemId) {
  const rows = q.all(`SELECT e.asset_tag, e.description, e.model, e.serial_no, e.last_cal, e.next_cal, e.cal_cert_no FROM activity_equipment ae JOIN equipment e ON e.id=ae.equipment_id WHERE ae.item_id=? ORDER BY e.asset_tag`, itemId);
  if (!rows.length) return '';
  return `<h3>Equipment used (traceability)</h3><table class="items"><thead><tr><th>Asset tag</th><th>Instrument</th><th>Serial no.</th><th>Calibrated</th><th>Certificate</th></tr></thead><tbody>${rows.map((e) => `<tr><td>${esc(e.asset_tag)}</td><td>${esc(e.description)}${e.model ? ' · ' + esc(e.model) : ''}</td><td>${esc(e.serial_no || '—')}</td><td>${d(e.last_cal)}</td><td>${esc(e.cal_cert_no || '—')}</td></tr>`).join('')}</tbody></table>`;
}
function dataBlock(itemId) {
  const rows = q.all('SELECT name, source, row_count, stats, qc, created_at FROM datasets WHERE item_id=? ORDER BY id', itemId);
  if (!rows.length) return '';
  return `<h3>Field data acquired</h3><table class="items"><thead><tr><th>Dataset</th><th>Source</th><th class="r">Rows</th><th>Quality</th><th>Acquired</th></tr></thead><tbody>${rows.map((x) => { let qc = {}; try { qc = JSON.parse(x.qc); } catch (_) {} return `<tr><td>${esc(x.name)}</td><td>${esc(x.source === 'instrument' ? 'Instrument capture' : 'File upload')}</td><td class="r">${x.row_count}</td><td>${qc.score != null ? qc.score + '/100' : '—'}</td><td>${dt(x.created_at)}</td></tr>`; }).join('')}</tbody></table>`;
}
function renderSample(id, req) {
  const s = q.get(`SELECT s.*, p.name project, c.name customer FROM samples s JOIN projects p ON p.id=s.project_id JOIN customers c ON c.id=p.customer_id WHERE s.id=?`, id);
  if (!s) throw new HttpError(404, 'Sample not found');
  const tests = q.all('SELECT t.*, e.asset_tag FROM sample_tests t LEFT JOIN equipment e ON e.id=t.equipment_id WHERE t.sample_id=? ORDER BY t.id', id);
  const events = q.all('SELECT * FROM sample_events WHERE sample_id=? ORDER BY id', id);
  const qr = qrSvg(`${origin(req)}/#/samples/${s.id}|${s.code}`, 120);
  const body = `<div style="display:flex;gap:20px;align-items:center;border:2px solid #1a2540;border-radius:12px;padding:14px 18px;margin-bottom:14px"><div>${qr}</div><div><div style="font:700 22px monospace">${esc(s.code)}</div><div style="font-size:14px"><b>${esc(s.sample_type)}</b>${s.source_ref ? ' · ' + esc(s.source_ref) : ''}${s.depth_from != null ? ` · ${s.depth_from}-${s.depth_to ?? ''} m` : ''}</div><div>${esc(s.customer)} · ${esc(s.project)}</div><div>Collected ${d(s.collected_at)} · Storage: ${esc(s.storage_location || '—')}${s.hazard ? ' · <b style="color:#c0392b">HAZARD</b>' : ''}</div></div></div>
${metaTable([['Received', d(s.received_at)], ['Condition', esc(s.condition || '—')], ['Container', esc(s.container || '—')], ['Quantity', s.quantity != null ? esc(s.quantity + ' ' + (s.unit || '')) : '—'], ['Priority', esc(s.priority)], ['Due date', d(s.due_date)]])}
<h3>Tests and results</h3><table class="items"><thead><tr><th>Test</th><th>Method</th><th>Specification</th><th class="r">Result</th><th>Flag</th><th>Instrument</th><th>Tested</th></tr></thead><tbody>${tests.map((t) => `<tr><td>${esc(t.test_name)}</td><td>${esc(t.method || '')}</td><td>${t.spec_min != null ? '≥ ' + t.spec_min : ''}${t.spec_min != null && t.spec_max != null ? ' and ' : ''}${t.spec_max != null ? '≤ ' + t.spec_max : ''}${t.spec_min == null && t.spec_max == null ? '—' : ''}</td><td class="r">${t.result_value != null ? esc(t.result_value + ' ' + (t.unit || '')) : '—'}</td><td>${esc(t.flag || '')}</td><td>${esc(t.asset_tag || '—')}</td><td>${d(t.tested_at)}</td></tr>`).join('') || '<tr><td colspan="7" style="color:#9aa3b4">No tests assigned</td></tr>'}</tbody></table>
<h3>Chain of custody</h3><table class="items"><thead><tr><th>When</th><th>Event</th><th>From → to</th><th>By</th><th>Notes</th></tr></thead><tbody>${events.map((e) => `<tr><td>${dt(e.ts)}</td><td>${esc(e.event)}</td><td>${esc([e.from_loc, e.to_loc].filter(Boolean).join(' → '))}</td><td>${esc(e.person || '')}</td><td>${esc(e.notes || '')}</td></tr>`).join('')}</tbody></table>`;
  return shell(`Sample ${s.code}`, 'Sample record & custody', s.code, body);
}

// ---------- more printable documents ----------
const tbl = (heads, rows, right = []) => `<table class="items"><thead><tr>${heads.map((x, i) => `<th class="${right.includes(i) ? 'r' : ''}">${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((r) => `<tr>${r.map((c, i) => `<td class="${right.includes(i) ? 'r' : ''}">${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${heads.length}" style="color:#9aa3b4">None</td></tr>`}</tbody></table>`;

function renderOrder(id) {
  const o = q.get('SELECT o.*, p.name project, p.code pcode, c.name customer FROM orders o JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id WHERE o.id=?', id);
  if (!o) throw new HttpError(404, 'Order not found');
  const items = q.all(`SELECT i.*, e.first_name || ' ' || e.last_name performer, r.status rstatus, (SELECT GROUP_CONCAT(eq.asset_tag, ', ') FROM activity_equipment ae JOIN equipment eq ON eq.id=ae.equipment_id WHERE ae.item_id=i.id) tags FROM order_items i LEFT JOIN employees e ON e.id=i.performed_by LEFT JOIN reports r ON r.item_id=i.id WHERE i.order_id=? ORDER BY i.id`, id);
  const body = `${metaTable([['Order date', d(o.order_date)], ['Category', esc(o.category)], ['Customer', esc(o.customer)], ['Project', `${esc(o.project)} (${esc(o.pcode)})`], ['Remarks', esc(o.remarks || '—')], ['Services', String(items.length)]])}
<h3>Services and activities</h3>${tbl(['Report no.', 'Service', 'Unit', 'Registered', 'Scheduled', 'Crew', 'Equipment', 'Completed', 'Actual qty', 'Report'], items.map((i) => [esc(i.report_no), esc(i.description), esc(i.unit || ''), qty(i.quantity), `${d(i.sched_start)} → ${d(i.sched_end)}`, esc(i.performer || '—'), esc(i.tags || '—'), d(i.actual_end), qty(i.actual_qty), esc(i.rstatus || '—')]), [3, 8])}
${stamps([['Raised by', o.created_by, o.created_at], ['Reviewed by', '', ''], ['Approved by', '', '']])}`;
  return shell(`Order ${o.number}`, 'Order sheet', o.number, body);
}
function renderCustomer(id) {
  const c = q.get('SELECT * FROM customers WHERE id=?', id);
  if (!c) throw new HttpError(404, 'Customer not found');
  const contacts = q.all('SELECT * FROM contacts WHERE customer_id=? ORDER BY id', id);
  const projects = q.all('SELECT p.*, (SELECT COUNT(*) FROM quotations x WHERE x.project_id=p.id AND x.is_latest=1) qn, (SELECT COUNT(*) FROM orders o WHERE o.project_id=p.id) onum FROM projects p WHERE p.customer_id=? ORDER BY id DESC', id);
  const body = `${metaTable([['Code', esc(c.code)], ['Type', esc(c.type)], ['Arabic name', esc(c.arabic_name || '—')], ['Tax reg. no.', esc(c.tax_no || '—')], ['Payment terms', esc(c.terms)], ['Default discount', (c.discount || 0) + ' %'], ['Credit limit', c.credit_limit ? money(c.credit_limit) + ' SAR' : 'No limit'], ['VAT profile', esc(c.vat_profile)],
    ['City', esc([c.city, c.country].filter(Boolean).join(', '))], ['Address', esc([c.building_no, c.street, c.district, c.post_code].filter(Boolean).join(' '))]])}
<h3>Contacts</h3>${tbl(['Name', 'Job title', 'Mobile', 'Email'], contacts.map((k) => [esc(`${k.title || ''} ${k.name}`.trim()), esc(k.job_title || ''), esc(k.mobile || ''), esc(k.email || '')]))}
<h3>Projects</h3>${tbl(['Code', 'Project', 'Stage', 'Type', 'Quotations', 'Orders'], projects.map((p) => [esc(p.code), esc(p.name), esc(p.stage || ''), esc(p.project_type || ''), String(p.qn), String(p.onum)]), [4, 5])}`;
  return shell(`Customer ${c.code}`, 'Customer profile', c.name, body);
}
function renderProject(id) {
  const p = q.get('SELECT p.*, c.name customer FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?', id);
  if (!p) throw new HttpError(404, 'Project not found');
  const parties = q.all('SELECT pp.role, c.name FROM project_parties pp JOIN customers c ON c.id=pp.customer_id WHERE pp.project_id=?', id);
  const quotes = q.all('SELECT number, rev, status, total, quote_date FROM quotations WHERE project_id=? ORDER BY id DESC', id);
  const orders = q.all('SELECT number, order_date, category FROM orders WHERE project_id=? ORDER BY id DESC', id);
  const body = `${metaTable([['Code', esc(p.code)], ['Customer', esc(p.customer)], ['Location', esc(p.location || '—')], ['Region', esc(p.region || '—')], ['Stage', esc(p.stage || '—')], ['Type / size', esc([p.project_type, p.size].filter(Boolean).join(' / ') || '—')], ['Customer ref.', esc(p.customer_ref || '—')], ['Started', d(p.date_started)], ['Expected value', p.expected_value ? money(p.expected_value) + ' SAR' : '—'], ['Duration', p.expected_days ? p.expected_days + ' days' : '—']])}
<h3>Parties</h3>${tbl(['Role', 'Company'], parties.map((x) => [esc(x.role), esc(x.name)]))}<h3>Quotations</h3>${tbl(['Number', 'Rev', 'Date', 'Status', 'Total (SAR)'], quotes.map((x) => [esc(x.number), String(x.rev), d(x.quote_date), esc(x.status), money(x.total)]), [4])}
<h3>Orders</h3>${tbl(['Order', 'Date', 'Category'], orders.map((x) => [esc(x.number), d(x.order_date), esc(x.category)]))}`;
  return shell(`Project ${p.code}`, 'Project sheet', p.code, body);
}
function renderNcr(id) {
  const n = q.get("SELECT n.*, e.first_name || ' ' || e.last_name owner_name FROM ncrs n LEFT JOIN employees e ON e.id=n.owner WHERE n.id=?", id);
  if (!n) throw new HttpError(404, 'Non-conformance not found');
  const box = (t, v) => `<h3>${esc(t)}</h3><div class="cond" style="min-height:54px">${esc(v || '—')}</div>`;
  const body = `${metaTable([['Category', esc(n.category)], ['Severity', esc(n.severity)], ['Status', esc(n.status)], ['Source', esc(n.source || '—')], ['Owner', esc(n.owner_name || '—')], ['Due', d(n.due_date)], ['Raised', `${d(n.opened_at)} by ${esc(n.opened_by)}`], ['Closed', n.closed_at ? `${d(n.closed_at)} by ${esc(n.closed_by)}` : '—']])}
${box('Title', n.title)}${box('Description', n.description)}${box('Root cause', n.root_cause)}${box('Corrective action', n.corrective_action)}${box('Preventive action', n.preventive_action)}${box('Effectiveness verification', n.effectiveness)}
${stamps([['Raised by', n.opened_by, n.opened_at], ['Owner', n.owner_name, ''], ['Closed / verified by', n.closed_by, n.closed_at]])}`;
  return shell(`NCR ${n.code}`, 'Non-conformance report', n.code, body);
}
function renderFieldReport(id) {
  const f = q.get('SELECT f.*, p.name project, c.name customer FROM field_reports f JOIN projects p ON p.id=f.project_id JOIN customers c ON c.id=p.customer_id WHERE f.id=?', id);
  if (!f) throw new HttpError(404, 'Field report not found');
  const box = (t, v) => `<h3>${esc(t)}</h3><div class="cond" style="min-height:48px">${esc(v || '—')}</div>`;
  const body = `${metaTable([['Date', d(f.report_date)], ['Shift', esc(f.shift || '')], ['Customer', esc(f.customer)], ['Project', esc(f.project)], ['Weather', esc(`${f.weather || '—'}${f.temperature != null ? ', ' + f.temperature + ' °C' : ''}`)], ['Working hours', esc(`${f.start_time || '—'} – ${f.end_time || '—'}`)], ['Crew', esc(f.crew || '—')], ['Quantity done', f.quantity_done != null ? esc(f.quantity_done + ' ' + (f.unit || '')) : '—']])}
${box('Equipment used', f.equipment_notes)}${box('Progress', f.progress_notes)}${box('Issues / delays', f.issues)}${box('Safety observations', f.safety_notes)}${stamps([['Author', f.author, f.created_at], ['Approved by', f.approved_by, f.approved_at]])}`;
  return shell(`Field report ${f.number}`, 'Daily field report', f.number, body);
}
function renderEquipmentHistory(id) {
  const e = q.get("SELECT e.*, p.first_name || ' ' || p.last_name custodian_name FROM equipment e LEFT JOIN employees p ON p.id=e.custodian WHERE e.id=?", id);
  if (!e) throw new HttpError(404, 'Equipment not found');
  const ev = q.all('SELECT * FROM equipment_events WHERE equipment_id=? ORDER BY event_date DESC, id DESC', id);
  const use = q.all(`SELECT i.report_no, i.description, i.actual_end, o.number onum, c.name customer FROM activity_equipment ae JOIN order_items i ON i.id=ae.item_id JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id WHERE ae.equipment_id=? ORDER BY COALESCE(i.actual_end,i.sched_start) DESC LIMIT 40`, id);
  const body = `${metaTable([['Asset tag', esc(e.asset_tag)], ['Status', esc(e.status)], ['Description', esc(e.description)], ['Model', esc(e.model || '—')], ['Serial no.', esc(e.serial_no || '—')], ['Manufacturer', esc(e.manufacturer || '—')], ['Custodian', esc(e.custodian_name || '—')], ['Location', esc(e.location || '—')], ['Last calibration', d(e.last_cal)], ['Next calibration', d(e.next_cal)], ['Certificate', esc(e.cal_cert_no || '—')], ['Suitable for', esc(e.methods || 'Any')]])}
<h3>Calibration, maintenance and repair history</h3>${tbl(['Date', 'Type', 'Result', 'Performed by', 'Certificate', 'Next due', 'Notes'], ev.map((x) => [d(x.event_date), esc(x.kind), esc(x.result || ''), esc(x.performed_by || ''), esc(x.cert_no || ''), d(x.due_date), esc(x.notes || '')]))}
<h3>Recent use (traceability)</h3>${tbl(['Report no.', 'Activity', 'Order', 'Customer', 'Completed'], use.map((x) => [esc(x.report_no), esc(x.description), esc(x.onum), esc(x.customer), d(x.actual_end)]))}`;
  return shell(`Equipment ${e.asset_tag}`, 'Equipment history record', e.asset_tag, body);
}
function renderStatement(id) {
  const c = q.get('SELECT * FROM customers WHERE id=?', id);
  if (!c) throw new HttpError(404, 'Customer not found');
  const invs = q.all(`SELECT v.number, v.inv_date, v.due_date, v.total, p.name project, COALESCE((SELECT SUM(amount) FROM payments x WHERE x.invoice_id=v.id),0) paid FROM invoices v JOIN projects p ON p.id=v.project_id WHERE p.customer_id=? AND v.status='approved' ORDER BY v.inv_date`, id);
  const pays = q.all('SELECT x.*, v.number inv FROM payments x JOIN invoices v ON v.id=x.invoice_id JOIN projects p ON p.id=v.project_id WHERE p.customer_id=? ORDER BY x.pay_date', id);
  const billed = invs.reduce((s, r) => s + r.total, 0), paid = invs.reduce((s, r) => s + r.paid, 0);
  const body = `${metaTable([['Customer', esc(c.name)], ['Code', esc(c.code)], ['VAT no.', esc(c.tax_no || '—')], ['Payment terms', esc(c.terms)], ['Billed', money(billed) + ' SAR'], ['Balance due', `<b>${money(billed - paid)} SAR</b>`]])}
<h3>Invoices</h3>${tbl(['Bill', 'Date', 'Due', 'Project', 'Total', 'Paid', 'Balance'], invs.map((v) => [esc(v.number), d(v.inv_date), d(v.due_date), esc(v.project), money(v.total), money(v.paid), money(v.total - v.paid)]), [4, 5, 6])}
<h3>Payments received</h3>${tbl(['Date', 'Bill', 'Method', 'Reference', 'Amount'], pays.map((x) => [d(x.pay_date), esc(x.inv), esc(x.method || ''), esc(x.reference || ''), money(x.amount)]), [4])}`;
  return shell(`Statement ${c.code}`, 'Customer statement', c.name, body);
}
function renderFieldTest(id) {
  const t = q.get("SELECT t.*, p.name project, c.name customer, e.first_name || ' ' || e.last_name tech, eq.asset_tag FROM field_tests t JOIN projects p ON p.id=t.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN employees e ON e.id=t.technician LEFT JOIN equipment eq ON eq.id=t.equipment_id WHERE t.id=?", id);
  if (!t) throw new HttpError(404, 'Test not found');
  let params = {}; try { params = JSON.parse(t.params || '{}'); } catch (_) {}
  const der = params._derived || {};
  const rows = Object.entries(params).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [esc(k.replace(/_/g, ' ')), esc(String(v))]);
  const body = `${metaTable([['Test', esc(t.code)], ['Type', esc(t.kind.replace(/_/g, ' '))], ['Date', d(t.test_date)], ['Status', esc(t.status)], ['Customer', esc(t.customer)], ['Project', esc(t.project)], ['Location', esc(t.location || '—')], ['Technician', esc(t.tech || '—')], ['Gauge / instrument', esc(t.asset_tag || '—')]])}
<h3>Measurements</h3>${tbl(['Parameter', 'Value'], rows.concat(Object.entries(der).map(([k, v]) => [esc(k.replace(/_/g, ' ') + ' (calculated)'), esc(String(v))])))}
<h3>Result</h3><div class="cond" style="font-size:16px"><b>${t.result_value != null ? esc(t.result_value + ' ' + (t.result_unit || '')) : '—'}</b> · specification ${t.spec_min != null ? '≥ ' + t.spec_min : ''}${t.spec_max != null ? ' ≤ ' + t.spec_max : ''} · <b style="color:${t.flag === 'pass' ? '#1a7f4b' : '#c0392b'}">${esc((t.flag || '').toUpperCase())}</b></div>${stamps([['Tested by', t.tech, t.created_at], ['Reviewed by', '', '']])}`;
  return shell(`Field test ${t.code}`, 'Field test record', t.code, body);
}
function renderPayment(id) {
  const x = q.get('SELECT x.*, v.number inv, v.total, c.name customer FROM payments x JOIN invoices v ON v.id=x.invoice_id JOIN projects p ON p.id=v.project_id JOIN customers c ON c.id=p.customer_id WHERE x.id=?', id);
  if (!x) throw new HttpError(404, 'Payment not found');
  const body = `${metaTable([['Receipt for', esc(x.inv)], ['Date received', d(x.pay_date)], ['Received from', esc(x.customer)], ['Method', esc(x.method || '—')], ['Reference', esc(x.reference || '—')], ['Amount received', `<b style="font-size:16px">${money(x.amount)} SAR</b>`]])}<p style="margin-top:20px">Received with thanks.</p>${stamps([['Received by', x.created_by, x.created_at], ['Customer signature', '', '']])}`;
  return shell(`Receipt ${x.id}`, 'Payment receipt', `R-${String(x.id).padStart(6, '0')}`, body);
}

function render(kind, id, req) {
  switch (kind) {
    case 'quotation': return renderQuotation(id);
    case 'confirmation': return renderConfirmation(id);
    case 'invoice': return renderInvoice(id);
    case 'delivery': return renderDelivery(id);
    case 'report': return renderReport(id, req);
    case 'binder': return renderBinder(id, req);
    case 'equipment': return renderEquipment(id, req);
    case 'sample': return renderSample(id, req);
    case 'order': return renderOrder(id);
    case 'customer': return renderCustomer(id);
    case 'project': return renderProject(id);
    case 'ncr': return renderNcr(id);
    case 'field-report': return renderFieldReport(id);
    case 'equipment-history': return renderEquipmentHistory(id);
    case 'statement': return renderStatement(id);
    case 'field-test': return renderFieldTest(id);
    case 'payment': return renderPayment(id);
    default: throw new HttpError(404, 'Unknown document');
  }
}

function verifyPage(token) {
  const r = /^[a-f0-9]{24}$/.test(token) ? q.get(`SELECT r.number, r.title, r.status, r.report_date, r.approved_by, r.approved_at, p.name project, c.name customer FROM reports r JOIN projects p ON p.id=r.project_id JOIN customers c ON c.id=p.customer_id WHERE r.token=?`, token) : null;
  const co = company();
  const css = 'body{font:15px/1.5 Arial,sans-serif;background:#eef0f4;margin:0;padding:30px 16px}.card{max-width:460px;margin:0 auto;background:#fff;border-radius:14px;padding:26px;box-shadow:0 4px 20px rgba(0,0,0,.1)}h1{font-size:18px;margin:0 0 4px}.ok{color:#1a7f4b;font-weight:700}.no{color:#c0392b;font-weight:700}dl{margin:16px 0 0}dt{font-size:11px;text-transform:uppercase;color:#7a8497;margin-top:10px}dd{margin:0;font-weight:600}';
  if (!r) return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div class="card"><h1>${esc(co.name)}</h1><p class="no">This report could not be verified.</p><p>The QR code does not match any report in our system.</p></div>`;
  const ok = r.status === 'approved';
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Report verification</title><style>${css}</style><div class="card"><h1>${esc(co.name)}</h1><div>Report verification</div>
<p class="${ok ? 'ok' : 'no'}">${ok ? '✔ Authentic, approved report' : '✖ This report is not approved (status: ' + esc(r.status) + ')'}</p>
<dl><dt>Report no.</dt><dd>${esc(r.number)}</dd><dt>Title</dt><dd>${esc(r.title)}</dd><dt>Customer</dt><dd>${esc(r.customer)}</dd><dt>Project</dt><dd>${esc(r.project)}</dd><dt>Report date</dt><dd>${d(r.report_date)}</dd><dt>Approved by</dt><dd>${esc(r.approved_by || '—')} ${dt(r.approved_at)}</dd></dl></div>`;
}

module.exports = { render, verifyPage, qrSvg };
