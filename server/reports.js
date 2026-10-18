'use strict';
// Report centre: one catalogue of printable reports, one per module. Every report takes filters, returns columns/rows/summary,
// and can be saved (settings or a frozen snapshot), printed, or exported by the browser.
const { q, audit } = require('./db');
const A = require('./auth');
const D = require('./domain');
const { projectStats } = require('./routes-data');
const { HttpError, can } = A;
const round2 = D.round2;
const TODAY = () => D.today();

const T = { text: 'text', num: 'num', money: 'money', date: 'date', pct: 'pct' };
const col = (key, label, type = 'text') => ({ key, label, type });
// date-range clause on a (possibly timestamp) column
const dr = (c, p, args) => { let s = ''; if (p.from) { s += ` AND date(${c}) >= ?`; args.push(p.from); } if (p.to) { s += ` AND date(${c}) <= ?`; args.push(p.to); } return s; };
const eq = (c, v, args) => { if (v == null || v === '') return ''; args.push(v); return ` AND ${c} = ?`; };

const F = {
  from: { key: 'from', label: 'From', type: 'date' }, to: { key: 'to', label: 'To', type: 'date' },
  customer: { key: 'customer_id', label: 'Customer', type: 'customer' },
  project: { key: 'project_id', label: 'Project', type: 'project' },
  status: (opts) => ({ key: 'status', label: 'Status', type: 'select', options: opts }),
  sel: (key, label, opts) => ({ key, label, type: 'select', options: opts }),
};
const RPT = [];
const def = (id, module, title, desc, filters, sums, run) => RPT.push({ id, module, title, desc, filters, sums, run });

const money = (v) => round2(v || 0);
const SG = () => q.all('SELECT DISTINCT service_group g FROM services ORDER BY 1').map((r) => r.g);

// ============================ Customers & sales ============================
def('customers-register', 'Customers & sales', 'Customer register', 'Every customer with terms, credit limit, projects, quotations and invoiced value.', [F.sel('city', 'City', () => q.all("SELECT DISTINCT city v FROM customers WHERE city IS NOT NULL ORDER BY 1").map((r) => r.v))], ['projects', 'invoiced'], (p) => {
  const a = []; const rows = q.all(`SELECT c.code, c.name, c.type, c.city, c.terms, c.credit_limit, c.vat_profile,
    (SELECT COUNT(*) FROM projects x WHERE x.customer_id=c.id) projects,
    (SELECT COUNT(*) FROM quotations x JOIN projects pr ON pr.id=x.project_id WHERE pr.customer_id=c.id AND x.is_latest=1) quotations,
    (SELECT COALESCE(SUM(v.total),0) FROM invoices v JOIN projects pr ON pr.id=v.project_id WHERE pr.customer_id=c.id AND v.status='approved') invoiced
    FROM customers c WHERE 1=1${eq('c.city', p.city, a)} ORDER BY c.name`, ...a);
  return { columns: [col('code', 'Code'), col('name', 'Customer'), col('type', 'Type'), col('city', 'City'), col('terms', 'Terms'), col('credit_limit', 'Credit limit', T.money), col('projects', 'Projects', T.num), col('quotations', 'Quotations', T.num), col('invoiced', 'Invoiced (SAR)', T.money)], rows };
});
def('sales-by-customer', 'Customers & sales', 'Sales by customer', 'Invoiced, collected and outstanding amounts per customer for the period.', [F.from, F.to], ['invoiced', 'collected', 'outstanding'], (p) => {
  const a = []; const w = dr('v.inv_date', p, a);
  const rows = q.all(`SELECT c.code, c.name customer, COUNT(*) invoices, ROUND(SUM(v.total),2) invoiced,
    ROUND(SUM((SELECT COALESCE(SUM(x.amount),0) FROM payments x WHERE x.invoice_id=v.id)),2) collected
    FROM invoices v JOIN projects pr ON pr.id=v.project_id JOIN customers c ON c.id=pr.customer_id WHERE v.status='approved'${w} GROUP BY c.id ORDER BY invoiced DESC`, ...a).map((r) => ({ ...r, outstanding: round2(r.invoiced - r.collected) }));
  return { columns: [col('code', 'Code'), col('customer', 'Customer'), col('invoices', 'Invoices', T.num), col('invoiced', 'Invoiced (SAR)', T.money), col('collected', 'Collected (SAR)', T.money), col('outstanding', 'Outstanding (SAR)', T.money)], rows };
});

// ============================ Projects ============================
def('project-status', 'Projects', 'Project status & completion', 'Every project with its completion state, progress and how much of the work is performed, reported, delivered and invoiced.', [F.sel('state', 'State', ['completed', 'in_progress', 'not_started', 'opportunity']), F.customer, F.sel('region', 'Region', () => q.all('SELECT DISTINCT region v FROM projects WHERE region IS NOT NULL ORDER BY 1').map((r) => r.v))], ['acts', 'billed', 'paid'], (p) => {
  const st = projectStats(); const a = [];
  let rows = q.all(`SELECT pr.*, c.name customer_name FROM projects pr JOIN customers c ON c.id=pr.customer_id WHERE 1=1${eq('pr.customer_id', p.customer_id, a)}${eq('pr.region', p.region, a)} ORDER BY pr.code`, ...a).map((r) => { const s = st(r); return { code: r.code, name: r.name, customer: r.customer_name, region: r.region, state: s.state.replace('_', ' '), _state: s.state, progress: s.progress, acts: s.acts, done: s.done, rep: s.rep, del: s.del, inv: s.inv, billed: money(s.billed), paid: money(s.paid), date_started: r.date_started, date_completed: r.date_completed }; });
  if (p.state) rows = rows.filter((r) => r._state === p.state);
  return { columns: [col('code', 'Code'), col('name', 'Project'), col('customer', 'Customer'), col('region', 'Region'), col('state', 'State'), col('progress', 'Progress %', T.pct), col('acts', 'Activities', T.num), col('done', 'Performed', T.num), col('rep', 'Reports approved', T.num), col('del', 'Delivered', T.num), col('inv', 'Invoiced', T.num), col('billed', 'Billed (SAR)', T.money), col('paid', 'Paid (SAR)', T.money), col('date_started', 'Started', T.date), col('date_completed', 'Completed', T.date)], rows };
});
def('projects-by-region', 'Projects', 'Projects by region and type', 'Count and expected value of projects grouped by region and project type.', [], ['projects', 'expected_value', 'completed'], () => ({
  columns: [col('region', 'Region'), col('project_type', 'Type'), col('projects', 'Projects', T.num), col('completed', 'Completed', T.num), col('expected_value', 'Expected value (SAR)', T.money)],
  rows: q.all("SELECT COALESCE(region,'—') region, COALESCE(project_type,'—') project_type, COUNT(*) projects, SUM(date_completed IS NOT NULL) completed, COALESCE(SUM(expected_value),0) expected_value FROM projects GROUP BY 1,2 ORDER BY 1,3 DESC") }));

// ============================ Quotations ============================
def('quotation-register', 'Quotations', 'Quotation register', 'All current quotation revisions in the period, with status and value.', [F.from, F.to, F.status(['draft', 'checking', 'approval', 'approved', 'part_confirmed', 'confirmed', 'declined']), F.customer], ['total'], (p) => {
  const a = []; const w = dr('q.quote_date', p, a) + eq('q.status', p.status, a) + eq('pr.customer_id', p.customer_id, a);
  return { columns: [col('number', 'Quotation'), col('rev', 'Rev', T.num), col('quote_date', 'Date', T.date), col('customer', 'Customer'), col('project', 'Project'), col('subject', 'Subject'), col('status', 'Status'), col('total', 'Total (SAR)', T.money)],
    rows: q.all(`SELECT q.number, q.rev, q.quote_date, c.name customer, pr.name project, q.subject, q.status, q.total FROM quotations q JOIN projects pr ON pr.id=q.project_id JOIN customers c ON c.id=pr.customer_id WHERE q.is_latest=1${w} ORDER BY q.quote_date DESC, q.number DESC`, ...a) };
});
def('quotation-conversion', 'Quotations', 'Quotation conversion by month', 'Quotations raised per month, how many were approved and confirmed, and the win rate.', [F.from, F.to], ['quotations', 'value', 'confirmed'], (p) => {
  const a = []; const w = dr('quote_date', p, a);
  const rows = q.all(`SELECT substr(quote_date,1,7) month, COUNT(*) quotations, COALESCE(SUM(total),0) value, SUM(status IN ('approved','part_confirmed','confirmed')) approved, SUM(status IN ('confirmed','part_confirmed')) confirmed, SUM(status='declined') declined FROM quotations WHERE is_latest=1${w} GROUP BY 1 ORDER BY 1`, ...a)
    .map((r) => ({ ...r, win_rate: r.quotations ? Math.round((100 * r.confirmed) / r.quotations) : 0 }));
  return { columns: [col('month', 'Month'), col('quotations', 'Quotations', T.num), col('value', 'Value (SAR)', T.money), col('approved', 'Approved', T.num), col('confirmed', 'Confirmed', T.num), col('declined', 'Declined', T.num), col('win_rate', 'Win rate %', T.pct)], rows };
});

// ============================ Confirmations & orders ============================
def('confirmation-register', 'Confirmations & orders', 'Confirmation register', 'Customer confirmations / POs and the status of the contract review.', [F.from, F.to, F.status(['draft', 'approved']), F.customer], ['total'], (p) => {
  const a = []; const w = dr('c.conf_date', p, a) + eq('c.status', p.status, a) + eq('pr.customer_id', p.customer_id, a);
  return { columns: [col('number', 'Confirmation'), col('conf_date', 'Date', T.date), col('customer', 'Customer'), col('project', 'Project'), col('po_number', 'PO no.'), col('kind', 'Kind'), col('status', 'Status'), col('total', 'Total (SAR)', T.money)],
    rows: q.all(`SELECT c.number, c.conf_date, cu.name customer, pr.name project, c.po_number, c.kind, c.status, c.total FROM confirmations c JOIN projects pr ON pr.id=c.project_id JOIN customers cu ON cu.id=pr.customer_id WHERE 1=1${w} ORDER BY c.conf_date DESC`, ...a) };
});
def('order-progress', 'Confirmations & orders', 'Order progress', 'For each order: how many activities are performed, reported, delivered and invoiced.', [F.from, F.to, F.customer], ['activities', 'performed'], (p) => {
  const a = []; const w = dr('o.order_date', p, a) + eq('pr.customer_id', p.customer_id, a);
  const rows = q.all(`SELECT o.number, o.order_date, cu.name customer, pr.name project, o.category,
    COUNT(i.id) activities, SUM(i.actual_end IS NOT NULL) performed, SUM(r.status='approved') reported, SUM(r.delivered=1) delivered, SUM(i.invoiced) invoiced
    FROM orders o JOIN projects pr ON pr.id=o.project_id JOIN customers cu ON cu.id=pr.customer_id LEFT JOIN order_items i ON i.order_id=o.id AND i.quantity>0 LEFT JOIN reports r ON r.item_id=i.id WHERE 1=1${w} GROUP BY o.id ORDER BY o.order_date DESC`, ...a)
    .map((r) => ({ ...r, reported: r.reported || 0, delivered: r.delivered || 0, progress: r.activities ? Math.round((100 * ((r.performed || 0) + (r.invoiced || 0))) / (2 * r.activities)) : 0 }));
  return { columns: [col('number', 'Order'), col('order_date', 'Date', T.date), col('customer', 'Customer'), col('project', 'Project'), col('category', 'Category'), col('activities', 'Activities', T.num), col('performed', 'Performed', T.num), col('reported', 'Reports approved', T.num), col('delivered', 'Delivered', T.num), col('invoiced', 'Invoiced', T.num), col('progress', 'Progress %', T.pct)], rows };
});

// ============================ Field & lab activities ============================
def('activity-register', 'Field & lab activities', 'Activity register', 'Every service activity with its schedule, crew, actual dates and whether it was reported and invoiced.', [F.from, F.to, F.sel('state', 'State', ['planned', 'in_field', 'performed', 'overdue']), F.sel('service_group', 'Service group', SG), F.customer], ['quantity'], (p) => {
  const a = []; const t = TODAY();
  let w = dr('COALESCE(i.actual_end, i.sched_start, o.order_date)', p, a) + eq('i.service_group', p.service_group, a) + eq('pr.customer_id', p.customer_id, a);
  if (p.state === 'performed') w += ' AND i.actual_end IS NOT NULL'; else if (p.state === 'in_field') w += ' AND i.actual_end IS NULL AND i.actual_start IS NOT NULL'; else if (p.state === 'overdue') { w += ' AND i.actual_end IS NULL AND i.sched_end < ?'; a.push(t); } else if (p.state === 'planned') w += ' AND i.actual_end IS NULL AND i.actual_start IS NULL';
  const rows = q.all(`SELECT o.number order_no, pr.name project, cu.name customer, i.service_group, i.description, i.quantity, i.unit, i.sched_start, i.sched_end, i.actual_end, e.first_name||' '||e.last_name crew, r.number report_no, r.status report_status, CASE WHEN i.invoiced=1 THEN 'Yes' ELSE '' END invoiced
    FROM order_items i JOIN orders o ON o.id=i.order_id JOIN projects pr ON pr.id=o.project_id JOIN customers cu ON cu.id=pr.customer_id LEFT JOIN employees e ON e.id=i.performed_by LEFT JOIN reports r ON r.item_id=i.id WHERE i.quantity>0${w} ORDER BY COALESCE(i.actual_end, i.sched_start) DESC, i.id DESC`, ...a);
  return { columns: [col('order_no', 'Order'), col('project', 'Project'), col('customer', 'Customer'), col('service_group', 'Group'), col('description', 'Activity'), col('quantity', 'Qty', T.num), col('unit', 'Unit'), col('sched_start', 'Planned start', T.date), col('sched_end', 'Planned end', T.date), col('actual_end', 'Performed', T.date), col('crew', 'Crew'), col('report_no', 'Report'), col('report_status', 'Report status'), col('invoiced', 'Invoiced')], rows };
});
def('pending-work', 'Field & lab activities', 'Pending work by project', 'What is still outstanding on each project: to perform, report, approve, deliver and invoice.', [F.customer], ['to_perform', 'to_report', 'to_approve', 'to_deliver', 'to_invoice'], (p) => {
  const a = []; const w = eq('pr.customer_id', p.customer_id, a);
  const rows = q.all(`SELECT pr.code, pr.name project, cu.name customer,
    SUM(i.actual_end IS NULL) to_perform,
    SUM(i.actual_end IS NOT NULL AND r.id IS NULL AND COALESCE(s.generate_report,1)=1) to_report,
    SUM(r.id IS NOT NULL AND r.status<>'approved') to_approve,
    SUM(r.status='approved' AND r.delivered=0) to_deliver,
    SUM(i.actual_end IS NOT NULL AND i.invoiced=0) to_invoice
    FROM order_items i JOIN orders o ON o.id=i.order_id JOIN projects pr ON pr.id=o.project_id JOIN customers cu ON cu.id=pr.customer_id LEFT JOIN services s ON s.id=i.service_id LEFT JOIN reports r ON r.item_id=i.id
    WHERE i.quantity>0${w} GROUP BY pr.id HAVING to_perform+to_report+to_approve+to_deliver+to_invoice>0 ORDER BY to_perform+to_report+to_approve+to_deliver+to_invoice DESC`, ...a);
  return { columns: [col('code', 'Code'), col('project', 'Project'), col('customer', 'Customer'), col('to_perform', 'To perform', T.num), col('to_report', 'To report', T.num), col('to_approve', 'To approve', T.num), col('to_deliver', 'To deliver', T.num), col('to_invoice', 'To invoice', T.num)], rows };
});
def('crew-productivity', 'Field & lab activities', 'Crew productivity', 'Activities performed per crew member in the period.', [F.from, F.to], ['activities', 'quantity'], (p) => {
  const a = []; const w = dr('i.actual_end', p, a);
  return { columns: [col('code', 'Code'), col('person', 'Crew member'), col('title', 'Title'), col('activities', 'Activities', T.num), col('quantity', 'Quantity done', T.num), col('first', 'First', T.date), col('last', 'Last', T.date)],
    rows: q.all(`SELECT e.code, e.first_name||' '||e.last_name person, e.title, COUNT(*) activities, ROUND(SUM(COALESCE(i.actual_qty,i.quantity)),1) quantity, MIN(i.actual_end) first, MAX(i.actual_end) last FROM order_items i JOIN employees e ON e.id=i.performed_by WHERE i.actual_end IS NOT NULL${w} GROUP BY e.id ORDER BY activities DESC`, ...a) };
});

// ============================ Technical reports ============================
def('technical-reports', 'Technical reports', 'Technical report register', 'Reports issued to customers with their approval and delivery status.', [F.from, F.to, F.status(['created', 'submitted', 'checked', 'approved', 'declined']), F.customer], [], (p) => {
  const a = []; const w = dr('r.report_date', p, a) + eq('r.status', p.status, a) + eq('pr.customer_id', p.customer_id, a);
  return { columns: [col('number', 'Report no.'), col('report_date', 'Date', T.date), col('customer', 'Customer'), col('project', 'Project'), col('title', 'Title'), col('status', 'Status'), col('approved_by', 'Approved by'), col('approved_at', 'Approved on', T.date), col('delivered', 'Delivered')],
    rows: q.all(`SELECT r.number, r.report_date, cu.name customer, pr.name project, r.title, r.status, r.approved_by, r.approved_at, CASE WHEN r.delivered=1 THEN 'Yes' ELSE 'No' END delivered FROM reports r JOIN projects pr ON pr.id=r.project_id JOIN customers cu ON cu.id=pr.customer_id WHERE 1=1${w} ORDER BY r.report_date DESC, r.number DESC`, ...a) };
});
def('report-turnaround', 'Technical reports', 'Report turnaround by service', 'Average days from field work to an approved report, per service group.', [F.from, F.to], ['reports', 'approved'], (p) => {
  const a = []; const w = dr('r.report_date', p, a);
  const rows = q.all(`SELECT i.service_group, COUNT(*) reports, SUM(r.status='approved') approved, ROUND(AVG(CASE WHEN r.status='approved' AND i.actual_end IS NOT NULL THEN julianday(r.approved_at)-julianday(i.actual_end) END),1) avg_days, SUM(r.status='declined') declined
    FROM reports r JOIN order_items i ON i.id=r.item_id WHERE 1=1${w} GROUP BY i.service_group ORDER BY reports DESC`, ...a).map((r) => ({ ...r, approved_pct: r.reports ? Math.round((100 * r.approved) / r.reports) : 0 }));
  return { columns: [col('service_group', 'Service group'), col('reports', 'Reports', T.num), col('approved', 'Approved', T.num), col('approved_pct', 'Approved %', T.pct), col('declined', 'Declined', T.num), col('avg_days', 'Avg days to approve', T.num)], rows };
});

// ============================ Deliveries ============================
def('delivery-register', 'Deliveries', 'Delivery register', 'Delivery notes with who delivered, who received and when.', [F.from, F.to, F.customer], [], (p) => {
  const a = []; const w = dr('d.delivery_date', p, a) + eq('pr.customer_id', p.customer_id, a);
  return { columns: [col('number', 'Delivery'), col('delivery_date', 'Date', T.date), col('customer', 'Customer'), col('project', 'Project'), col('method', 'Method'), col('delivered_by', 'Delivered by'), col('received_by', 'Received by'), col('date_received', 'Received on', T.date), col('status', 'Status')],
    rows: q.all(`SELECT d.number, d.delivery_date, cu.name customer, pr.name project, d.method, d.delivered_by, d.received_by, d.date_received, d.status FROM deliveries d JOIN projects pr ON pr.id=d.project_id JOIN customers cu ON cu.id=pr.customer_id WHERE 1=1${w} ORDER BY d.delivery_date DESC`, ...a) };
});

// ============================ Finance ============================
def('invoice-register', 'Finance', 'Tax invoice register', 'Invoices with net, VAT, total, amount collected and balance.', [F.from, F.to, F.status(['draft', 'approved']), F.customer], ['subtotal', 'tax_amount', 'total', 'paid', 'balance'], (p) => {
  const a = []; const w = dr('v.inv_date', p, a) + eq('v.status', p.status, a) + eq('pr.customer_id', p.customer_id, a);
  const rows = q.all(`SELECT v.number, v.tax_invoice_no, v.inv_date, v.due_date, cu.name customer, pr.name project, v.status, ROUND(v.subtotal - v.discount_amount,2) subtotal, v.tax_amount, v.total, (SELECT COALESCE(SUM(x.amount),0) FROM payments x WHERE x.invoice_id=v.id) paid FROM invoices v JOIN projects pr ON pr.id=v.project_id JOIN customers cu ON cu.id=pr.customer_id WHERE 1=1${w} ORDER BY v.inv_date DESC, v.number DESC`, ...a)
    .map((r) => ({ ...r, paid: round2(r.paid), balance: r.status === 'approved' ? round2(r.total - r.paid) : 0 }));
  return { columns: [col('number', 'Invoice'), col('tax_invoice_no', 'Tax invoice no.'), col('inv_date', 'Date', T.date), col('due_date', 'Due', T.date), col('customer', 'Customer'), col('project', 'Project'), col('status', 'Status'), col('subtotal', 'Net (SAR)', T.money), col('tax_amount', 'VAT (SAR)', T.money), col('total', 'Total (SAR)', T.money), col('paid', 'Paid (SAR)', T.money), col('balance', 'Balance (SAR)', T.money)], rows };
});
def('receivables-aging', 'Finance', 'Receivables ageing', 'Unpaid approved invoices grouped by how long they are overdue, per customer.', [F.customer], ['current', 'd1_30', 'd31_60', 'd61_90', 'd90', 'balance'], (p) => {
  const a = []; const t = TODAY(); const by = new Map();
  for (const v of q.all(`SELECT v.id, v.total, COALESCE(v.due_date, v.inv_date) due, cu.id cid, cu.name customer FROM invoices v JOIN projects pr ON pr.id=v.project_id JOIN customers cu ON cu.id=pr.customer_id WHERE v.status='approved'${eq('pr.customer_id', p.customer_id, a)}`, ...a)) {
    const bal = round2(v.total - q.get('SELECT COALESCE(SUM(amount),0) s FROM payments WHERE invoice_id=?', v.id).s); if (bal <= 0.01) continue;
    const days = Math.floor((new Date(t) - new Date(v.due)) / 864e5);
    const r = by.get(v.cid) || { customer: v.customer, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90: 0, balance: 0 };
    r[days <= 0 ? 'current' : days <= 30 ? 'd1_30' : days <= 60 ? 'd31_60' : days <= 90 ? 'd61_90' : 'd90'] += bal; r.balance += bal; by.set(v.cid, r);
  }
  const rows = [...by.values()].map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? round2(v) : v]))).sort((x, y) => y.balance - x.balance);
  return { columns: [col('customer', 'Customer'), col('current', 'Not yet due', T.money), col('d1_30', '1-30 days', T.money), col('d31_60', '31-60 days', T.money), col('d61_90', '61-90 days', T.money), col('d90', 'Over 90 days', T.money), col('balance', 'Total outstanding', T.money)], rows };
});
def('payments-received', 'Finance', 'Payments received', 'Every payment recorded against an invoice in the period.', [F.from, F.to, F.customer], ['amount'], (p) => {
  const a = []; const w = dr('x.pay_date', p, a) + eq('pr.customer_id', p.customer_id, a);
  return { columns: [col('pay_date', 'Date', T.date), col('invoice', 'Invoice'), col('customer', 'Customer'), col('project', 'Project'), col('method', 'Method'), col('reference', 'Reference'), col('amount', 'Amount (SAR)', T.money)],
    rows: q.all(`SELECT x.pay_date, v.number invoice, cu.name customer, pr.name project, x.method, x.reference, x.amount FROM payments x JOIN invoices v ON v.id=x.invoice_id JOIN projects pr ON pr.id=v.project_id JOIN customers cu ON cu.id=pr.customer_id WHERE 1=1${w} ORDER BY x.pay_date DESC`, ...a) };
});
def('sales-by-service', 'Finance', 'Sales by service group', 'Invoiced quantity and net sales per service group for the period.', [F.from, F.to], ['quantity', 'amount'], (p) => {
  const a = []; const w = dr('v.inv_date', p, a);
  return { columns: [col('service_group', 'Service group'), col('lines', 'Invoice lines', T.num), col('quantity', 'Quantity', T.num), col('amount', 'Net sales (SAR)', T.money)],
    rows: q.all(`SELECT COALESCE(i.service_group,'Other') service_group, COUNT(*) lines, ROUND(SUM(l.quantity),1) quantity, ROUND(SUM(l.line_total),2) amount FROM invoice_lines l JOIN invoices v ON v.id=l.invoice_id LEFT JOIN order_items i ON i.id=l.order_item_id WHERE v.status='approved'${w} GROUP BY 1 ORDER BY amount DESC`, ...a) };
});
def('monthly-sales', 'Finance', 'Monthly sales & collections', 'Net sales, VAT, total invoiced and cash collected for each month.', [F.from, F.to], ['net', 'vat', 'total', 'collected'], (p) => {
  const a = []; const w = dr('v.inv_date', p, a); const b = []; const wp = dr('x.pay_date', p, b);
  const m = new Map(); const get = (k) => m.get(k) || (m.set(k, { month: k, invoices: 0, net: 0, vat: 0, total: 0, collected: 0 }), m.get(k));
  for (const r of q.all(`SELECT substr(v.inv_date,1,7) m, COUNT(*) n, SUM(v.subtotal-v.discount_amount) net, SUM(v.tax_amount) vat, SUM(v.total) total FROM invoices v WHERE v.status='approved'${w} GROUP BY 1`, ...a)) Object.assign(get(r.m), { invoices: r.n, net: round2(r.net), vat: round2(r.vat), total: round2(r.total) });
  for (const r of q.all(`SELECT substr(x.pay_date,1,7) m, SUM(x.amount) s FROM payments x WHERE 1=1${wp} GROUP BY 1`, ...b)) get(r.m).collected = round2(r.s);
  return { columns: [col('month', 'Month'), col('invoices', 'Invoices', T.num), col('net', 'Net sales (SAR)', T.money), col('vat', 'VAT (SAR)', T.money), col('total', 'Total invoiced (SAR)', T.money), col('collected', 'Collected (SAR)', T.money)], rows: [...m.values()].sort((x, y) => x.month.localeCompare(y.month)) };
});

// ============================ Laboratory ============================
const SAMPLE_STATUS = ['registered', 'in_storage', 'in_testing', 'tested', 'reviewed', 'returned', 'disposed'];
def('sample-register', 'Laboratory', 'Lab sample register', 'Samples received in the period with status, storage and test counts.', [F.from, F.to, F.status(SAMPLE_STATUS), F.sel('sample_type', 'Sample type', () => q.all('SELECT DISTINCT sample_type v FROM samples ORDER BY 1').map((r) => r.v))], ['tests'], (p) => {
  const a = []; const w = dr('COALESCE(s.received_at, s.collected_at)', p, a) + eq('s.status', p.status, a) + eq('s.sample_type', p.sample_type, a);
  return { columns: [col('code', 'Sample'), col('sample_type', 'Type'), col('project', 'Project'), col('collected_at', 'Collected', T.date), col('received_at', 'Received', T.date), col('storage_location', 'Storage'), col('due_date', 'Due', T.date), col('status', 'Status'), col('priority', 'Priority'), col('tests', 'Tests', T.num)],
    rows: q.all(`SELECT s.code, s.sample_type, pr.name project, s.collected_at, s.received_at, s.storage_location, s.due_date, s.status, s.priority, (SELECT COUNT(*) FROM sample_tests t WHERE t.sample_id=s.id) tests FROM samples s LEFT JOIN projects pr ON pr.id=s.project_id WHERE 1=1${w} ORDER BY s.code`, ...a) };
});
def('test-results', 'Laboratory', 'Laboratory test results', 'Individual test results with specification limits and pass / fail flags.', [F.from, F.to, F.sel('flag', 'Result', ['pass', 'fail', 'warn']), F.status(['pending', 'in_progress', 'done', 'reviewed'])], [], (p) => {
  const a = []; const w = dr('COALESCE(t.tested_at, t.created_at)', p, a) + eq('t.flag', p.flag, a) + eq('t.status', p.status, a);
  return { columns: [col('sample', 'Sample'), col('test_name', 'Test'), col('method', 'Method'), col('result_value', 'Result', T.num), col('unit', 'Unit'), col('spec_min', 'Spec min', T.num), col('spec_max', 'Spec max', T.num), col('flag', 'Flag'), col('status', 'Status'), col('analyst', 'Analyst'), col('tested_at', 'Tested', T.date)],
    rows: q.all(`SELECT s.code sample, t.test_name, t.method, t.result_value, t.unit, t.spec_min, t.spec_max, t.flag, t.status, t.analyst, t.tested_at FROM sample_tests t JOIN samples s ON s.id=t.sample_id WHERE 1=1${w} ORDER BY s.code, t.id`, ...a) };
});
def('overdue-samples', 'Laboratory', 'Overdue samples', 'Samples past their due date that are not yet reviewed, returned or disposed.', [], [], () => {
  const t = TODAY();
  const rows = q.all("SELECT s.code, s.sample_type, pr.name project, s.status, s.due_date, s.priority FROM samples s LEFT JOIN projects pr ON pr.id=s.project_id WHERE s.due_date < ? AND s.status NOT IN ('reviewed','returned','disposed') ORDER BY s.due_date", t).map((r) => ({ ...r, days_late: Math.floor((new Date(t) - new Date(r.due_date)) / 864e5) }));
  return { columns: [col('code', 'Sample'), col('sample_type', 'Type'), col('project', 'Project'), col('status', 'Status'), col('priority', 'Priority'), col('due_date', 'Due', T.date), col('days_late', 'Days late', T.num)], rows };
});

// ============================ Equipment ============================
const calState = (next) => { const t = TODAY(); if (!next) return 'No schedule'; if (next < t) return 'Overdue'; if (next <= new Date(new Date(t).getTime() + 30 * 864e5).toISOString().slice(0, 10)) return 'Due soon'; return 'Valid'; };
def('equipment-register', 'Equipment & calibration', 'Equipment register', 'All equipment with custodian, location and calibration state.', [F.sel('status', 'Status', () => q.all('SELECT DISTINCT status v FROM equipment ORDER BY 1').map((r) => r.v)), F.sel('cal', 'Calibration', ['Valid', 'Due soon', 'Overdue']), F.sel('kind', 'Kind', ['Field', 'Lab', 'Office'])], [], (p) => {
  const a = []; let rows = q.all(`SELECT * FROM equipment WHERE 1=1${eq('status', p.status, a)}${eq('kind', p.kind, a)} ORDER BY asset_tag`, ...a).map((e) => ({ asset_tag: e.asset_tag, description: e.description, model: e.model, serial_no: e.serial_no, manufacturer: e.manufacturer, kind: e.kind, location: e.location, status: e.status, last_cal: e.last_cal, next_cal: e.next_cal, cal_state: calState(e.next_cal) }));
  if (p.cal) rows = rows.filter((r) => r.cal_state === p.cal);
  return { columns: [col('asset_tag', 'Asset tag'), col('description', 'Equipment'), col('model', 'Model'), col('serial_no', 'Serial'), col('manufacturer', 'Manufacturer'), col('kind', 'Kind'), col('location', 'Location'), col('status', 'Status'), col('last_cal', 'Last calibrated', T.date), col('next_cal', 'Next due', T.date), col('cal_state', 'Calibration')], rows };
});
def('calibration-due', 'Equipment & calibration', 'Calibration due', 'Equipment whose calibration is overdue or falls due inside the chosen window.', [F.sel('days', 'Due within (days)', ['30', '60', '90', '180', '365'])], [], (p) => {
  const t = TODAY(), lim = new Date(new Date(t).getTime() + Number(p.days || 90) * 864e5).toISOString().slice(0, 10);
  const rows = q.all('SELECT asset_tag, description, serial_no, custodian, location, last_cal, next_cal, cal_cert_no FROM equipment WHERE next_cal IS NOT NULL AND next_cal <= ? ORDER BY next_cal', lim).map((r) => ({ ...r, days_left: Math.floor((new Date(r.next_cal) - new Date(t)) / 864e5) }));
  return { columns: [col('asset_tag', 'Asset tag'), col('description', 'Equipment'), col('serial_no', 'Serial'), col('location', 'Location'), col('last_cal', 'Last calibrated', T.date), col('next_cal', 'Next due', T.date), col('days_left', 'Days left', T.num), col('cal_cert_no', 'Certificate')], rows };
});
def('equipment-utilization', 'Equipment & calibration', 'Equipment utilisation', 'How often each instrument was used on activities in the period.', [F.from, F.to], ['activities'], (p) => {
  const a = []; const w = dr('COALESCE(i.actual_end, i.sched_start)', p, a);
  return { columns: [col('asset_tag', 'Asset tag'), col('description', 'Equipment'), col('kind', 'Kind'), col('activities', 'Activities', T.num), col('performed', 'Performed', T.num), col('first', 'First use', T.date), col('last', 'Last use', T.date)],
    rows: q.all(`SELECT e.asset_tag, e.description, e.kind, COUNT(*) activities, SUM(i.actual_end IS NOT NULL) performed, MIN(COALESCE(i.actual_end, i.sched_start)) first, MAX(COALESCE(i.actual_end, i.sched_start)) last FROM activity_equipment ae JOIN equipment e ON e.id=ae.equipment_id JOIN order_items i ON i.id=ae.item_id WHERE 1=1${w} GROUP BY e.id ORDER BY activities DESC`, ...a) };
});
def('calibration-history', 'Equipment & calibration', 'Calibration & maintenance history', 'Calibration and maintenance events recorded in the period.', [F.from, F.to, F.sel('kind', 'Event', ['calibration', 'maintenance', 'repair', 'verification'])], ['cost'], (p) => {
  const a = []; const w = dr('ev.event_date', p, a) + eq('ev.kind', p.kind, a);
  return { columns: [col('event_date', 'Date', T.date), col('asset_tag', 'Asset tag'), col('description', 'Equipment'), col('kind', 'Event'), col('vendor', 'Vendor'), col('cert_no', 'Certificate'), col('result', 'Result'), col('due_date', 'Next due', T.date), col('cost', 'Cost (SAR)', T.money)],
    rows: q.all(`SELECT ev.event_date, e.asset_tag, e.description, ev.kind, ev.vendor, ev.cert_no, ev.result, ev.due_date, ev.cost FROM equipment_events ev JOIN equipment e ON e.id=ev.equipment_id WHERE 1=1${w} ORDER BY ev.event_date DESC`, ...a) };
});

// ============================ Quality ============================
def('ncr-register', 'Quality', 'Non-conformance register', 'Non-conformances with severity, owner, due date and status.', [F.from, F.to, F.status(['open', 'investigating', 'action', 'closed']), F.sel('severity', 'Severity', ['minor', 'major', 'critical'])], [], (p) => {
  const a = []; const w = dr('n.opened_at', p, a) + eq('n.status', p.status, a) + eq('n.severity', p.severity, a);
  return { columns: [col('code', 'NCR'), col('title', 'Title'), col('category', 'Category'), col('severity', 'Severity'), col('status', 'Status'), col('related', 'Related to'), col('owner', 'Owner'), col('opened_at', 'Opened', T.date), col('due_date', 'Due', T.date), col('closed_at', 'Closed', T.date)],
    rows: q.all(`SELECT n.code, n.title, n.category, n.severity, n.status, n.related_entity||' #'||COALESCE(n.related_id,'') related, n.owner, n.opened_at, n.due_date, n.closed_at FROM ncrs n WHERE 1=1${w} ORDER BY n.opened_at DESC`, ...a) };
});

// ============================ Field & geotechnical ============================
def('field-tests', 'Field & geotechnical', 'Field test register', 'Field tests with measured value, specification limits and pass / fail flag.', [F.from, F.to, F.sel('kind', 'Test', () => q.all('SELECT DISTINCT kind v FROM field_tests ORDER BY 1').map((r) => r.v)), F.sel('flag', 'Result', ['pass', 'fail', 'warn'])], [], (p) => {
  const a = []; const w = dr('f.test_date', p, a) + eq('f.kind', p.kind, a) + eq('f.flag', p.flag, a);
  return { columns: [col('code', 'Test'), col('kind', 'Kind'), col('test_date', 'Date', T.date), col('project', 'Project'), col('location', 'Location'), col('result_value', 'Result', T.num), col('result_unit', 'Unit'), col('spec_min', 'Min', T.num), col('spec_max', 'Max', T.num), col('flag', 'Flag'), col('technician', 'Technician')],
    rows: q.all(`SELECT f.code, f.kind, f.test_date, pr.name project, f.location, f.result_value, f.result_unit, f.spec_min, f.spec_max, f.flag, f.technician FROM field_tests f LEFT JOIN projects pr ON pr.id=f.project_id WHERE 1=1${w} ORDER BY f.test_date DESC`, ...a) };
});
def('boreholes', 'Field & geotechnical', 'Borehole & drilling register', 'Boreholes with planned and drilled depth, method, rig and status.', [F.from, F.to, F.sel('status', 'Status', ['planned', 'drilling', 'completed', 'abandoned'])], ['planned_depth', 'drilled_depth'], (p) => {
  const a = []; const w = dr('COALESCE(b.start_date, b.created_at)', p, a) + eq('b.status', p.status, a);
  return { columns: [col('code', 'Borehole'), col('project', 'Project'), col('location', 'Location'), col('method', 'Method'), col('rig', 'Rig'), col('driller', 'Driller'), col('planned_depth', 'Planned (m)', T.num), col('drilled_depth', 'Drilled (m)', T.num), col('water_level', 'Water level (m)', T.num), col('start_date', 'Start', T.date), col('end_date', 'End', T.date), col('status', 'Status')],
    rows: q.all(`SELECT b.code, pr.name project, b.location, b.method, b.rig, b.driller, b.planned_depth, b.drilled_depth, b.water_level, b.start_date, b.end_date, b.status FROM boreholes b LEFT JOIN projects pr ON pr.id=b.project_id WHERE 1=1${w} ORDER BY b.code`, ...a) };
});
def('design-parameters', 'Field & geotechnical', 'Design parameters', 'Recommended geotechnical design parameters per project.', [F.project], [], (p) => {
  const a = [];
  return { columns: [col('project', 'Project'), col('parameter', 'Parameter'), col('value', 'Value', T.num), col('unit', 'Unit'), col('source', 'Source'), col('basis', 'Basis'), col('status', 'Status'), col('recommended_by', 'Recommended by')],
    rows: q.all(`SELECT pr.name project, d.parameter, d.value, d.unit, d.source, d.basis, d.status, d.recommended_by FROM design_params d LEFT JOIN projects pr ON pr.id=d.project_id WHERE 1=1${eq('d.project_id', p.project_id, a)} ORDER BY pr.name, d.parameter`, ...a) };
});

// ============================ Fleet ============================
def('vehicle-register', 'Fleet', 'Vehicle register & document expiry', 'Vehicles with licence and insurance expiry flags.', [], [], () => {
  const t = TODAY(), soon = new Date(new Date(t).getTime() + 30 * 864e5).toISOString().slice(0, 10);
  const flag = (d) => (!d ? '—' : d < t ? 'Expired' : d <= soon ? 'Expires soon' : 'Valid');
  return { columns: [col('name', 'Vehicle'), col('plate_no', 'Plate'), col('vtype', 'Type'), col('driver', 'Driver'), col('status', 'Status'), col('odometer', 'Odometer (km)', T.num), col('license_expiry', 'Licence expiry', T.date), col('license_flag', 'Licence'), col('insurance_expiry', 'Insurance expiry', T.date), col('insurance_flag', 'Insurance')],
    rows: q.all('SELECT * FROM vehicles ORDER BY name').map((v) => ({ ...v, license_flag: flag(v.license_expiry), insurance_flag: flag(v.insurance_expiry) })) };
});
def('fuel-consumption', 'Fleet', 'Fuel consumption', 'Fills, litres, cost and km per litre for each vehicle in the period.', [F.from, F.to], ['fills', 'litres', 'cost'], (p) => {
  const a = []; const w = dr('f.log_date', p, a);
  const rows = q.all(`SELECT v.name vehicle, v.plate_no, COUNT(*) fills, ROUND(SUM(f.litres),1) litres, ROUND(SUM(COALESCE(f.cost,0)),2) cost, MIN(f.odometer) o1, MAX(f.odometer) o2 FROM fuel_logs f JOIN vehicles v ON v.id=f.vehicle_id WHERE 1=1${w} GROUP BY v.id ORDER BY litres DESC`, ...a)
    .map((r) => { const km = (r.o2 || 0) - (r.o1 || 0); return { ...r, km: km > 0 ? Math.round(km) : 0, km_per_litre: km > 0 && r.litres ? round2(km / r.litres) : null }; });
  return { columns: [col('vehicle', 'Vehicle'), col('plate_no', 'Plate'), col('fills', 'Fills', T.num), col('litres', 'Litres', T.num), col('cost', 'Cost (SAR)', T.money), col('km', 'Distance (km)', T.num), col('km_per_litre', 'km / litre', T.num)], rows };
});

// ============================ People & enquiries ============================
def('task-register', 'People & enquiries', 'Work task register', 'Tasks with assignee, priority, due date and status.', [F.status(['todo', 'doing', 'blocked', 'done']), F.sel('priority', 'Priority', ['low', 'normal', 'high', 'urgent'])], [], (p) => {
  const a = [];
  return { columns: [col('title', 'Task'), col('assignee', 'Assignee'), col('priority', 'Priority'), col('status', 'Status'), col('due_date', 'Due', T.date), col('completed_at', 'Completed', T.date), col('related', 'Related to')],
    rows: q.all(`SELECT t.title, t.assignee, t.priority, t.status, t.due_date, t.completed_at, COALESCE(t.related_entity||' #'||t.related_id,'') related FROM tasks t WHERE 1=1${eq('t.status', p.status, a)}${eq('t.priority', p.priority, a)} ORDER BY t.due_date`, ...a) };
});
def('inquiry-register', 'People & enquiries', 'Inquiry register', 'Customer inquiries received in the period and what became of them.', [F.from, F.to, F.status(['new', 'in_progress', 'quoted', 'closed', 'lost']), F.customer], [], (p) => {
  const a = []; const w = dr('i.received_at', p, a) + eq('i.status', p.status, a) + eq('i.customer_id', p.customer_id, a);
  return { columns: [col('code', 'Inquiry'), col('received_at', 'Received', T.date), col('customer', 'Customer'), col('received_via', 'Via'), col('subject', 'Subject'), col('due_date', 'Respond by', T.date), col('status', 'Status'), col('quotation', 'Quotation')],
    rows: q.all(`SELECT i.code, i.received_at, cu.name customer, i.received_via, i.subject, i.due_date, i.status, qq.number quotation FROM inquiries i LEFT JOIN customers cu ON cu.id=i.customer_id LEFT JOIN quotations qq ON qq.id=i.quotation_id WHERE 1=1${w} ORDER BY i.received_at DESC`, ...a) };
});

// ---------- engine ----------
const byId = new Map(RPT.map((r) => [r.id, r]));
function runReport(id, params = {}) {
  const r = byId.get(id); if (!r) throw new HttpError(404, 'Unknown report');
  const p = {}; for (const f of r.filters) { const v = params[f.key]; if (v !== undefined && v !== null && String(v) !== '') p[f.key] = String(v); }
  const res = r.run(p);
  const rows = res.rows.map((x) => { const o = { ...x }; delete o._state; return o; });
  const totals = {}; for (const k of r.sums || []) totals[k] = round2(rows.reduce((s, x) => s + (Number(x[k]) || 0), 0));
  const summary = [{ label: 'Records', value: rows.length, type: 'num' }, ...(r.sums || []).map((k) => { const c = res.columns.find((x) => x.key === k); return { label: c ? c.label : k, value: totals[k], type: c && c.type === 'money' ? 'money' : 'num' }; })].slice(0, 6);
  const used = r.filters.filter((f) => p[f.key]).map((f) => `${f.label}: ${f.type === 'customer' ? (q.get('SELECT name FROM customers WHERE id=?', p[f.key]) || {}).name : f.type === 'project' ? (q.get('SELECT name FROM projects WHERE id=?', p[f.key]) || {}).name : p[f.key]}`);
  return { id: r.id, module: r.module, title: r.title, desc: r.desc, params: p, filtersText: used.join(' · ') || 'No filters - all records', columns: res.columns, rows, totals, summary, generated_at: new Date().toISOString().slice(0, 19).replace('T', ' ') };
}
const catalog = () => RPT.map((r) => ({ id: r.id, module: r.module, title: r.title, desc: r.desc, filters: r.filters.map((f) => ({ ...f, options: typeof f.options === 'function' ? f.options() : f.options })) }));

function mount(app, { wrap, int }) {
  app.get('/api/rpt/catalog', wrap(() => catalog()));
  app.get('/api/rpt/run/:id', wrap((req) => runReport(req.params.id, req.query)));
  app.get('/api/rpt/saved', wrap((req) => q.all('SELECT id, report_id, name, kind, params, created_by, created_at FROM report_saves ORDER BY id DESC').map((s) => ({ ...s, params: JSON.parse(s.params || '{}'), title: (byId.get(s.report_id) || {}).title, mine: s.created_by === req.user.username }))));
  app.get('/api/rpt/saved/:id', wrap((req) => {
    const s = q.get('SELECT * FROM report_saves WHERE id=?', int(req.params.id)); if (!s) throw new HttpError(404, 'Saved report not found');
    if (s.kind === 'snapshot' && s.result) return { ...JSON.parse(s.result), saved: { id: s.id, name: s.name, kind: s.kind, created_by: s.created_by, created_at: s.created_at } };
    return { ...runReport(s.report_id, JSON.parse(s.params || '{}')), saved: { id: s.id, name: s.name, kind: s.kind, created_by: s.created_by, created_at: s.created_at } };
  }));
  app.post('/api/rpt/saved', wrap((req) => {
    const b = req.body || {}; const name = String(b.name || '').trim().slice(0, 120);
    if (!name) throw new HttpError(400, 'Give the report a name'); if (!byId.has(b.report_id)) throw new HttpError(400, 'Unknown report');
    const kind = b.kind === 'snapshot' ? 'snapshot' : 'settings';
    const params = b.params || {}; const res = kind === 'snapshot' ? runReport(b.report_id, params) : null;
    const r = q.run('INSERT INTO report_saves(report_id,name,kind,params,result,created_by) VALUES(?,?,?,?,?,?)', b.report_id, name, kind, JSON.stringify(params), res ? JSON.stringify(res) : null, req.user.username);
    audit(req.user, 'create', 'saved_report', Number(r.lastInsertRowid), name, '');
    return { id: Number(r.lastInsertRowid) };
  }));
  app.delete('/api/rpt/saved/:id', wrap((req) => {
    const s = q.get('SELECT * FROM report_saves WHERE id=?', int(req.params.id)); if (!s) throw new HttpError(404, 'Saved report not found');
    if (s.created_by !== req.user.username && !can(req.user, 'config')) throw new HttpError(403, 'Only the owner or an administrator can delete this saved report');
    q.run('DELETE FROM report_saves WHERE id=?', s.id); audit(req.user, 'delete', 'saved_report', s.id, s.name, ''); return { ok: true };
  }));
}
module.exports = { mount, runReport, catalog, RPT };
