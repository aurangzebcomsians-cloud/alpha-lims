'use strict';
// Read-only endpoints: lookups, grids, record details, report centre and dashboards.
const { q, getSetting } = require('./db');
const A = require('./auth');
const D = require('./domain');
const { HttpError } = A;

const LOOKUPS = {
  customer_types: ['Governmental', 'Contractor', 'Consultant', 'Owner', 'Private', 'Supplier'],
  terms: ['Immediate', 'Advance payment', 'Partial advance', 'Next to delivery of report', '30 days', '45 days', '60 days'],
  project_stages: ['Concept', 'Tender', 'Design', 'Construction', 'Completed'],
  project_types: ['Agriculture', 'Building', 'Construction', 'Gas', 'Industrial', 'Infrastructure', 'Marine', 'Mining', 'Oil', 'Power', 'Water'],
  project_sizes: ['Small', 'Medium', 'Large', 'Mega'],
  regions: ['Central', 'Eastern', 'Western', 'Northern', 'Southern', 'NEOM / Tabuk'],
  party_roles: ['Owner', 'Consultant', 'Contractor', 'Project client', 'PMC'],
  inquiry_via: ['Email', 'Phone', 'Text message', 'Site visit', 'Tender portal'],
  payment_methods: ['Bank transfer', 'Cash', 'Cheque', 'Card'],
  delivery_methods: ['Email', 'By hand', 'Courier', 'Client portal'],
  quote_categories: ['Proposal for Geophysical'],
  order_categories: ['Geophysical Testing'],
  file_categories: ['General', 'CR', 'VAT Cert', 'Company profile', 'Contract', 'PO', 'Email', 'Drawing', 'Specification', 'Site visit', 'Calibration certificate', 'Manual', 'Maintenance record', 'Report', 'Signed receipt', 'Photo', 'CV', 'Certificate', 'Gate pass', 'Insurance', 'Vehicle registration', 'Accident record', 'Other'],
  service_groups: ['ERT', 'GPR', 'MASW', 'SRT', 'VES', 'IP', 'EM', 'MAG', 'GRAV', 'HVSR', 'BHL', 'XHS', 'SUP'],
  units: ['m', 'm²', 'point', 'station', 'spread', 'line', 'hole', 'day', 'lump sum'],
  titles: ['Mr.', 'Ms.', 'Eng.', 'Dr.', 'Prof.'],
  staff_types: ['Office', 'Site', 'Lab'],
  equipment_status: ['Active', 'Inactive', 'Out of service', 'Under repair'],
  vehicle_types: ['Car', 'Pickup', 'Truck', 'Tractor', 'Drilling rig', 'Van'],
  fuel_types: ['Petrol 91', 'Petrol 95', 'Diesel'],
  authorizations: ['Cash payment', 'Verbal approval', 'Email approval', 'Company stamp'],
  sample_types: require('./domain3').SAMPLE_TYPES, sample_conditions: require('./domain3').CONDITIONS, test_library: require('./domain3').TEST_LIBRARY, ncr_categories: require('./domain3').NCR_CATEGORIES,
  ncr_severity: ['Minor', 'Major', 'Critical'], priorities: ['Urgent', 'Normal', 'Low'], equipment_kinds: ['Field', 'Laboratory'], event_kinds: ['calibration', 'maintenance', 'repair', 'inspection', 'note'],
  countries: ['Saudi Arabia', 'Jordan', 'UAE', 'Kuwait', 'Oman', 'Qatar', 'Bahrain', 'Egypt'],
};

const dateRange = (col, from, to) => {
  const parts = [], args = [];
  if (from) { parts.push(`${col} >= ?`); args.push(from); }
  if (to) { parts.push(`${col} <= ?`); args.push(to + ' 23:59:59'); }
  return { sql: parts.length ? ' AND ' + parts.join(' AND ') : '', args };
};


// ---------- project completion engine ----------
const PROJECT_STATS_SQL = `WITH it AS (SELECT o.project_id pid, i.id, i.actual_end, i.invoiced, COALESCE(s.generate_report,1) gr, r.status rs, r.delivered rd, o.category cat
    FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN services s ON s.id=i.service_id LEFT JOIN reports r ON r.item_id=i.id WHERE i.quantity>0 AND o.category<>'Materials Testing')
  SELECT pid, COUNT(*) acts, SUM(actual_end IS NOT NULL) done, SUM(gr=0 OR rs='approved') rep, SUM(gr=0 OR rd=1) del, SUM(invoiced) inv FROM it GROUP BY pid`;
function projectStats() {
  const m = new Map();
  for (const r of q.all(PROJECT_STATS_SQL)) m.set(r.pid, r);
  const quotes = new Map(q.all("SELECT project_id pid, COUNT(*) n, SUM(status IN ('approved','part_confirmed','confirmed')) ok, SUM(status IN ('confirmed','part_confirmed')) won FROM quotations WHERE is_latest=1 GROUP BY project_id").map((r) => [r.pid, r]));
  const confs = new Map(q.all("SELECT project_id pid, COUNT(*) n, SUM(status='approved') ok FROM confirmations GROUP BY project_id").map((r) => [r.pid, r]));
  const paid = new Map(q.all(`SELECT v.project_id pid, COALESCE(SUM(v.total),0) billed, COALESCE(SUM((SELECT COALESCE(SUM(x.amount),0) FROM payments x WHERE x.invoice_id=v.id)),0) paid FROM invoices v WHERE v.status='approved' GROUP BY v.project_id`).map((r) => [r.pid, r]));
  return (p) => {
    const a = m.get(p.id) || { acts: 0, done: 0, rep: 0, del: 0, inv: 0 };
    const qu = quotes.get(p.id) || { n: 0, ok: 0, won: 0 }, cf = confs.get(p.id) || { n: 0, ok: 0 }, pd = paid.get(p.id) || { billed: 0, paid: 0 };
    const progress = a.acts ? Math.round((100 * (a.done + a.rep + a.del + a.inv)) / (4 * a.acts)) : 0;
    const complete = a.acts > 0 && a.done === a.acts && a.rep === a.acts && a.del === a.acts && a.inv === a.acts;
    const state = complete ? 'completed' : a.acts > 0 ? (a.done > 0 ? 'in_progress' : 'not_started') : p.opportunity ? 'opportunity' : 'not_started';
    return { ...a, quotes: qu.n, quotes_ok: qu.ok, confs: cf.n, confs_ok: cf.ok, billed: pd.billed, paid: pd.paid, fully_paid: pd.billed > 0 && pd.paid >= pd.billed - 0.01, progress: complete ? 100 : Math.min(99, progress), state };
  };
}

function mount(app, { wrap, int }) {
  const get = (p, fn) => app.get(p, wrap((req, res) => fn(req, res)));

  get('/api/meta', (req) => {
    const pending = {
      quote_check: q.get("SELECT COUNT(*) c FROM quotations WHERE status='checking'").c,
      quote_approval: q.get("SELECT COUNT(*) c FROM quotations WHERE status='approval'").c,
      report_check: q.get("SELECT COUNT(*) c FROM reports WHERE status='submitted'").c,
      report_approval: q.get("SELECT COUNT(*) c FROM reports WHERE status='checked'").c,
      confirm_review: q.get("SELECT COUNT(*) c FROM confirmations WHERE status='draft'").c,
      invoice_approval: q.get("SELECT COUNT(*) c FROM invoices WHERE status='draft' AND (SELECT COUNT(*) FROM invoice_lines l WHERE l.invoice_id=invoices.id)>0").c,
      lab_review: q.get("SELECT COUNT(*) c FROM sample_tests WHERE status='completed' AND reviewed_at IS NULL").c,
      delivery_open: q.get("SELECT COUNT(*) c FROM deliveries WHERE status='draft'").c,
      calibration_due: q.get("SELECT COUNT(*) c FROM equipment WHERE status='Active' AND next_cal IS NOT NULL AND next_cal <= date('now','+30 day')").c,
    };
    const settings = {};
    for (const k of ['company_name', 'company_address', 'company_phone', 'company_email', 'company_vat', 'default_conditions', 'require_equipment']) settings[k] = getSetting(k, '');
    return {
      lookups: { ...LOOKUPS, ...JSON.parse(getSetting('lookups_override', '{}')), currencies: q.all("SELECT code FROM masters WHERE kind='currency' AND active=1 ORDER BY code").map((r) => r.code) }, pending, settings, roles: Object.fromEntries(Object.entries(A.ROLES).map(([k, v]) => [k, v.label])),
      employees: q.all("SELECT id, code, first_name || ' ' || last_name name, title, staff_type, active FROM employees ORDER BY first_name"),
      services: q.all('SELECT id, code, short_name, description, service_group, unit, price, method, active FROM services WHERE active=1 ORDER BY service_group, description'),
    };
  });

  // ----- customers -----
  get('/api/customers', () => q.all(`SELECT c.*, (SELECT COUNT(*) FROM projects p WHERE p.customer_id=c.id) project_count, (SELECT COUNT(*) FROM contacts k WHERE k.customer_id=c.id) contact_count,
    (SELECT COUNT(*) FROM files f WHERE f.entity='customer' AND f.entity_id=c.id) file_count FROM customers c ORDER BY c.id DESC`));
  get('/api/customers/:id', (req) => {
    const c = D.must(q.get('SELECT * FROM customers WHERE id=?', int(req.params.id)), 'Customer');
    return { ...c, contacts: q.all('SELECT * FROM contacts WHERE customer_id=? ORDER BY id', c.id), projects: q.all('SELECT id, code, name, stage, project_type FROM projects WHERE customer_id=? ORDER BY id DESC', c.id) };
  });
  get('/api/contacts', (req) => {
    if (req.query.project_id) {
      const p = D.must(q.get('SELECT customer_id FROM projects WHERE id=?', int(req.query.project_id)), 'Project');
      return q.all(`SELECT k.*, CASE WHEN k.project_id IS NULL THEN 'Customer' ELSE 'Project' END level FROM contacts k WHERE k.project_id=? OR k.customer_id=? ORDER BY k.name`, int(req.query.project_id), p.customer_id);
    }
    if (req.query.customer_id) return q.all("SELECT k.*, 'Customer' level FROM contacts k WHERE customer_id=? ORDER BY name", int(req.query.customer_id));
    return q.all('SELECT * FROM contacts ORDER BY name');
  });

  // ----- projects -----
  get('/api/projects', () => {
    const st = projectStats();
    return q.all(`SELECT p.*, c.name customer_name, c.code customer_code,
    (SELECT COUNT(*) FROM quotations x WHERE x.project_id=p.id AND x.is_latest=1) quote_count, (SELECT COUNT(*) FROM orders o WHERE o.project_id=p.id) order_count
    FROM projects p JOIN customers c ON c.id=p.customer_id ORDER BY p.id DESC`).map((p) => ({ ...p, ...st(p) }));
  });
  get('/api/projects/:id/journey', (req) => {
    const p = D.must(q.get('SELECT * FROM projects WHERE id=?', int(req.params.id)), 'Project');
    const x = projectStats()(p);
    const step = (key, label, done, total, hint, href) => ({ key, label, done, total, state: total === 0 ? 'todo' : done >= total ? 'done' : done > 0 ? 'partial' : 'todo', hint, href });
    const steps = [
      step('quote', 'Quotation approved', x.quotes_ok ? 1 : 0, 1, x.quotes ? (x.quotes_ok ? 'Approved by the manager' : 'Waiting for check / approval') : 'No quotation yet', '#/quotations'),
      step('confirm', 'Customer confirmed (contract review)', x.confs_ok ? 1 : 0, 1, x.confs ? (x.confs_ok ? 'PO reviewed and approved' : 'Confirmation needs contract review') : 'No confirmation yet', '#/confirmations'),
      step('order', 'Order raised', x.acts ? 1 : 0, 1, x.acts ? `${x.acts} service(s) registered` : 'No order or services yet', '#/orders'),
      step('field', 'Field / lab work performed', x.done, x.acts, `${x.done} of ${x.acts} activities completed`, '#/orders'),
      step('reports', 'Reports approved', x.rep, x.acts, `${x.rep} of ${x.acts} reports approved`, '#/reports'),
      step('delivered', 'Reports delivered (signed)', x.del, x.acts, `${x.del} of ${x.acts} delivered`, '#/deliveries'),
      step('invoiced', 'Work invoiced', x.inv, x.acts, `${x.inv} of ${x.acts} activities billed`, '#/financial'),
      step('paid', 'Payment received', x.fully_paid ? 1 : 0, x.billed ? 1 : 0, x.billed ? `${Math.round(x.paid).toLocaleString('en-US')} of ${Math.round(x.billed).toLocaleString('en-US')} SAR collected` : 'Nothing billed yet', '#/financial?tab=receivables'),
    ];
    const todo = [];
    const open = (sql, ...a) => q.all(sql, ...a);
    const pend = open("SELECT number, status FROM quotations WHERE project_id=? AND is_latest=1 AND status IN ('draft','checking','approval','declined')", p.id);
    for (const qn of pend) todo.push({ text: `Quotation ${qn.number} is ${qn.status === 'approval' ? 'awaiting approval' : qn.status === 'checking' ? 'being checked' : qn.status}`, href: '#/quotations' });
    for (const c of open("SELECT number FROM confirmations WHERE project_id=? AND status='draft'", p.id)) todo.push({ text: `Confirmation ${c.number} needs contract review`, href: '#/confirmations' });
    const left = x.acts - x.done; if (left > 0) todo.push({ text: `${left} activit${left > 1 ? 'ies' : 'y'} still to be performed`, href: '#/orders' });
    const noRep = q.get("SELECT COUNT(*) c FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN reports r ON r.item_id=i.id LEFT JOIN services s ON s.id=i.service_id WHERE o.project_id=? AND i.actual_end IS NOT NULL AND r.id IS NULL AND COALESCE(s.generate_report,1)=1 AND o.category<>'Materials Testing'", p.id).c; if (noRep) todo.push({ text: `${noRep} performed activit${noRep > 1 ? 'ies have' : 'y has'} no report`, href: '#/centre/pending?kind=to_report' });
    const inRev = q.get("SELECT COUNT(*) c FROM reports WHERE project_id=? AND status<>'approved'", p.id).c; if (inRev) todo.push({ text: `${inRev} report(s) in draft or review`, href: '#/report-approvals' });
    const nd = q.get("SELECT COUNT(*) c FROM reports WHERE project_id=? AND status='approved' AND delivered=0", p.id).c; if (nd) todo.push({ text: `${nd} approved report(s) not delivered`, href: '#/centre/pending?kind=to_deliver' });
    const ni = q.get("SELECT COUNT(*) c FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.project_id=? AND i.actual_end IS NOT NULL AND i.invoiced=0", p.id).c; if (ni) todo.push({ text: `${ni} completed activit${ni > 1 ? 'ies' : 'y'} not invoiced`, href: '#/centre/pending?kind=to_invoice' });
    if (x.billed && !x.fully_paid) todo.push({ text: `${Math.round(x.billed - x.paid).toLocaleString('en-US')} SAR still to be collected`, href: '#/financial?tab=receivables' });
    return { ...x, steps, todo };
  });
  get('/api/projects/:id', (req) => {
    const p = D.must(q.get('SELECT p.*, c.name customer_name FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?', int(req.params.id)), 'Project');
    return {
      ...p, parties: q.all('SELECT pp.id, pp.role, pp.customer_id, c.name customer_name FROM project_parties pp JOIN customers c ON c.id=pp.customer_id WHERE pp.project_id=? ORDER BY pp.id', p.id),
      contacts: q.all('SELECT * FROM contacts WHERE project_id=? ORDER BY id', p.id),
      quotations: q.all('SELECT id, number, rev, status, total, quote_date FROM quotations WHERE project_id=? ORDER BY id DESC', p.id),
      orders: q.all('SELECT id, number, order_date FROM orders WHERE project_id=? ORDER BY id DESC', p.id),
    };
  });

  // ----- services / employees / equipment / vehicles -----
  get('/api/services', () => q.all('SELECT * FROM services ORDER BY service_group, description'));
  get('/api/employees', () => q.all(`SELECT e.*, e.first_name || ' ' || e.last_name name, s.first_name || ' ' || s.last_name supervisor_name FROM employees e LEFT JOIN employees s ON s.id=e.supervisor_id ORDER BY e.id`));
  get('/api/equipment', () => q.all(`SELECT q.*, e.first_name || ' ' || e.last_name custodian_name,
    CASE WHEN q.next_cal IS NULL THEN 'n/a' WHEN q.next_cal < date('now') THEN 'overdue' WHEN q.next_cal <= date('now','+30 day') THEN 'due soon' ELSE 'valid' END cal_state
    FROM equipment q LEFT JOIN employees e ON e.id=q.custodian ORDER BY q.id`));
  get('/api/vehicles', () => q.all(`SELECT v.*, e.first_name || ' ' || e.last_name driver_name,
    CASE WHEN v.insurance_expiry IS NULL THEN 'n/a' WHEN v.insurance_expiry < date('now') THEN 'overdue' WHEN v.insurance_expiry <= date('now','+30 day') THEN 'due soon' ELSE 'valid' END insurance_state
    FROM vehicles v LEFT JOIN employees e ON e.id=v.driver ORDER BY v.id`));

  // ----- quotations -----
  const QSEL = `SELECT x.*, p.name project_name, p.code project_code, c.name customer_name, c.id customer_id, e.first_name || ' ' || e.last_name signed_by_name, k.name contact_name, k.mobile contact_mobile, k.email contact_email, p.department project_department, p.customer_ref project_no,
    (SELECT COUNT(*) FROM quotation_lines l WHERE l.quotation_id=x.id) line_count, (SELECT COUNT(*) FROM confirmations cf WHERE cf.quotation_id=x.id) conf_count,
    (SELECT cf.number FROM confirmations cf WHERE cf.quotation_id=x.id ORDER BY cf.id DESC LIMIT 1) last_conf_no, (SELECT cf.conf_date FROM confirmations cf WHERE cf.quotation_id=x.id ORDER BY cf.id DESC LIMIT 1) last_conf_date
    FROM quotations x JOIN projects p ON p.id=x.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN employees e ON e.id=x.signed_by LEFT JOIN contacts k ON k.id=x.contact_id`;
  get('/api/quotations', (req) => {
    const where = ['1=1'], args = [];
    if (req.query.status) { where.push(`x.status IN (${req.query.status.split(',').map(() => '?').join(',')})`); args.push(...req.query.status.split(',')); }
    if (req.query.latest !== '0') where.push('x.is_latest=1');
    const r = dateRange('x.quote_date', req.query.from, req.query.to); args.push(...r.args);
    return q.all(`${QSEL} WHERE ${where.join(' AND ')}${r.sql} ORDER BY x.id DESC`, ...args);
  });
  get('/api/quotations/:id', (req) => {
    const x = D.must(q.get(`${QSEL} WHERE x.id=?`, int(req.params.id)), 'Quotation');
    return {
      ...x, lines: q.all('SELECT * FROM quotation_lines WHERE quotation_id=? ORDER BY service_group, sort, id', x.id),
      revisions: q.all('SELECT id, rev, status, total, created_at FROM quotations WHERE number=? ORDER BY rev', x.number),
      confirmations: q.all('SELECT id, number, status, conf_date, po_number, total FROM confirmations WHERE quotation_id=? ORDER BY id', x.id),
      confirmed: q.all(`SELECT cl.quotation_line_id, SUM(COALESCE(cl.quantity,0)) qty FROM confirmation_lines cl JOIN confirmations c ON c.id=cl.confirmation_id WHERE c.quotation_id=? GROUP BY cl.quotation_line_id`, x.id),
    };
  });

  // ----- confirmations -----
  const CSEL = `SELECT cf.*, p.name project_name, p.code project_code, c.name customer_name, x.number quote_number, x.rev quote_rev, x.quote_date quote_date, k.name contact_name, k.mobile contact_mobile, c.id customer_id, p.customer_ref project_no,
    (SELECT COUNT(*) FROM confirmation_lines l WHERE l.confirmation_id=cf.id) line_count, (SELECT COUNT(*) FROM files f WHERE f.entity='confirmation' AND f.entity_id=cf.id) file_count
    FROM confirmations cf JOIN projects p ON p.id=cf.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN quotations x ON x.id=cf.quotation_id LEFT JOIN contacts k ON k.id=cf.contact_id`;
  get('/api/confirmations', (req) => {
    const where = ['1=1'], args = [];
    if (req.query.status) { where.push('cf.status=?'); args.push(req.query.status); }
    const r = dateRange('cf.conf_date', req.query.from, req.query.to); args.push(...r.args);
    return q.all(`${CSEL} WHERE ${where.join(' AND ')}${r.sql} ORDER BY cf.id DESC`, ...args);
  });
  get('/api/confirmations/:id', (req) => {
    const c = D.must(q.get(`${CSEL} WHERE cf.id=?`, int(req.params.id)), 'Confirmation');
    const lines = q.all(`SELECT l.*, (SELECT COALESCE(SUM(oi.quantity),0) FROM order_items oi WHERE oi.confirmation_line_id=l.id) registered FROM confirmation_lines l WHERE confirmation_id=? ORDER BY l.id`, c.id);
    return { ...c, lines: lines.map((l) => ({ ...l, remaining: l.open_qty || l.quantity == null ? null : D.round2(l.quantity - l.registered) })) };
  });
  // approved quotations that can still be confirmed (lines + already confirmed qty)
  get('/api/quotations/:id/confirm-lines', (req) => {
    const x = D.must(q.get('SELECT * FROM quotations WHERE id=?', int(req.params.id)), 'Quotation');
    return q.all(`SELECT l.*, (SELECT COALESCE(SUM(COALESCE(cl.quantity,0)),0) FROM confirmation_lines cl WHERE cl.quotation_line_id=l.id) confirmed_qty FROM quotation_lines l WHERE l.quotation_id=? ORDER BY l.service_group, l.sort, l.id`, x.id);
  });

  // ----- orders -----
  const OSEL = `SELECT o.*, p.name project_name, p.code project_code, c.name customer_name,
    (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) item_count,
    (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id AND i.actual_end IS NOT NULL) done_count,
    (SELECT COALESCE(SUM(i.quantity*i.unit_price),0) FROM order_items i WHERE i.order_id=o.id) value,
    (SELECT COUNT(*) FROM reports r WHERE r.order_id=o.id) report_count
    FROM orders o JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id`;
  get('/api/orders', (req) => {
    const r = dateRange('o.order_date', req.query.from, req.query.to);
    return q.all(`${OSEL} WHERE 1=1${r.sql} ORDER BY o.id DESC`, ...r.args);
  });
  const ITEM_SQL = `SELECT i.*, e.first_name || ' ' || e.last_name performed_by_name, r.id report_id, r.status report_status, r.report_date, r.delivered,
    CASE WHEN i.invoiced=1 THEN 'invoiced' WHEN r.delivered=1 THEN 'delivered' WHEN r.status='approved' THEN 'approved' WHEN r.id IS NOT NULL THEN 'reported'
      WHEN i.actual_end IS NOT NULL THEN 'performed' WHEN i.sched_start IS NOT NULL THEN 'scheduled' ELSE 'registered' END stage,
    COALESCE(i.actual_qty, i.quantity) bill_qty, (SELECT COUNT(*) FROM files f WHERE f.entity='activity' AND f.entity_id=i.id) file_count,
    (SELECT GROUP_CONCAT(eq.asset_tag, ', ') FROM activity_equipment ae JOIN equipment eq ON eq.id=ae.equipment_id WHERE ae.item_id=i.id) equipment_tags, (SELECT COUNT(*) FROM datasets d WHERE d.item_id=i.id) dataset_count
    FROM order_items i LEFT JOIN employees e ON e.id=i.performed_by LEFT JOIN reports r ON r.item_id=i.id`;
  get('/api/orders/:id', (req) => {
    const o = D.must(q.get(`${OSEL} WHERE o.id=?`, int(req.params.id)), 'Order');
    return { ...o, items: q.all(`${ITEM_SQL} WHERE i.order_id=? ORDER BY i.id`, o.id) };
  });
  get('/api/orders/:id/available', (req) => {
    const o = D.must(q.get('SELECT * FROM orders WHERE id=?', int(req.params.id)), 'Order');
    const rows = q.all(`SELECT cl.*, cf.number conf_number, cf.po_number FROM confirmation_lines cl JOIN confirmations cf ON cf.id=cl.confirmation_id WHERE cf.project_id=? AND cf.status='approved' ORDER BY cf.id, cl.id`, o.project_id);
    return rows.map((l) => ({ ...l, remaining: (() => { const r = D.remainingQty(l.id); return Number.isFinite(r) ? r : null; })() }));
  });
  get('/api/order-items/:id', (req) => D.must(q.get(`${ITEM_SQL} WHERE i.id=?`, int(req.params.id)), 'Activity'));

  // ----- reports (approval inbox + list) -----
  const RSEL = `SELECT r.*, o.number order_number, p.name project_name, p.code project_code, c.name customer_name, i.description item_description, i.service_group, i.actual_qty, i.unit,
    (SELECT COUNT(*) FROM files f WHERE f.entity='report' AND f.entity_id=r.id) file_count
    FROM reports r JOIN orders o ON o.id=r.order_id JOIN projects p ON p.id=r.project_id JOIN customers c ON c.id=p.customer_id JOIN order_items i ON i.id=r.item_id`;
  get('/api/reports', (req) => {
    const where = ['1=1'], args = [];
    if (req.query.status) { const s = req.query.status.split(','); where.push(`r.status IN (${s.map(() => '?').join(',')})`); args.push(...s); }
    const r = dateRange('r.report_date', req.query.from, req.query.to); args.push(...r.args);
    return q.all(`${RSEL} WHERE ${where.join(' AND ')}${r.sql} ORDER BY r.id DESC`, ...args);
  });
  get('/api/reports/:id', (req) => D.must(q.get(`${RSEL} WHERE r.id=?`, int(req.params.id)), 'Report'));

  // ----- invoices -----
  const ISEL = `SELECT v.*, p.name project_name, p.code project_code, c.name customer_name, c.id customer_id, c.tax_no, c.has_identity, k.name contact_name,
    (SELECT COUNT(*) FROM invoice_lines l WHERE l.invoice_id=v.id) line_count,
    COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0) paid,
    ROUND(v.total - COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0), 2) balance,
    CASE WHEN v.status<>'approved' THEN 'n/a' WHEN v.total - COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0) <= 0.005 THEN 'paid'
      WHEN v.due_date < date('now') THEN 'overdue' WHEN COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0) > 0 THEN 'partial' ELSE 'unpaid' END pay_status
    FROM invoices v JOIN projects p ON p.id=v.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN contacts k ON k.id=v.contact_id`;
  get('/api/invoices', (req) => {
    const r = dateRange('v.inv_date', req.query.from, req.query.to);
    return q.all(`${ISEL} WHERE 1=1${r.sql} ORDER BY v.id DESC`, ...r.args);
  });
  get('/api/invoices/:id', (req) => {
    const v = D.must(q.get(`${ISEL} WHERE v.id=?`, int(req.params.id)), 'Invoice');
    return { ...v, payments: q.all('SELECT * FROM payments WHERE invoice_id=? ORDER BY pay_date, id', v.id), lines: q.all(`SELECT l.*, i.report_no, o.number order_number, i.actual_end, r.report_date FROM invoice_lines l JOIN order_items i ON i.id=l.order_item_id JOIN orders o ON o.id=i.order_id LEFT JOIN reports r ON r.item_id=i.id WHERE l.invoice_id=? ORDER BY l.id`, v.id) };
  });
  get('/api/invoices/:id/candidates', (req) => D.invoiceCandidates(int(req.params.id), req.query.all === '1'));

  // ----- deliveries -----
  const DSEL = `SELECT d.*, p.name project_name, p.code project_code, c.name customer_name, k.name contact_name, e.first_name || ' ' || e.last_name delivered_by_name,
    (SELECT COUNT(*) FROM delivery_lines l WHERE l.delivery_id=d.id) line_count
    FROM deliveries d JOIN projects p ON p.id=d.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN contacts k ON k.id=d.contact_id LEFT JOIN employees e ON e.id=d.delivered_by`;
  get('/api/deliveries', (req) => {
    const r = dateRange('d.delivery_date', req.query.from, req.query.to);
    return q.all(`${DSEL} WHERE 1=1${r.sql} ORDER BY d.id DESC`, ...r.args);
  });
  get('/api/deliveries/:id', (req) => {
    const d = D.must(q.get(`${DSEL} WHERE d.id=?`, int(req.params.id)), 'Delivery');
    return { ...d, lines: q.all(`SELECT l.id, r.id report_id, r.number, r.title, r.report_date, o.number order_number FROM delivery_lines l JOIN reports r ON r.id=l.report_id JOIN orders o ON o.id=r.order_id WHERE l.delivery_id=? ORDER BY l.id`, d.id) };
  });
  get('/api/deliveries/:id/candidates', (req) => D.deliveryCandidates(int(req.params.id)));

  // ----- report centre (pending / completed work) -----
  const CENTRE_SEL = `SELECT i.id, i.report_no, i.description, i.service_group, i.unit, i.quantity, i.actual_qty, i.unit_price, i.sched_start, i.sched_end, i.actual_start, i.actual_end, i.invoiced,
    o.number order_number, o.order_date, p.code project_code, p.name project_name, c.name customer_name, e.first_name || ' ' || e.last_name performed_by,
    r.id report_id, r.status report_status, r.report_date, r.approved_at, r.delivered,
    (SELECT d.number FROM delivery_lines dl JOIN deliveries d ON d.id=dl.delivery_id WHERE dl.report_id=r.id) delivery_number,
    (SELECT d.delivery_date FROM delivery_lines dl JOIN deliveries d ON d.id=dl.delivery_id WHERE dl.report_id=r.id) delivery_date,
    (SELECT v.number FROM invoice_lines il JOIN invoices v ON v.id=il.invoice_id WHERE il.order_item_id=i.id) invoice_number,
    COALESCE(i.actual_qty, i.quantity) * i.unit_price amount
    FROM order_items i JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id
    LEFT JOIN employees e ON e.id=i.performed_by LEFT JOIN reports r ON r.item_id=i.id`;
  const CENTRE = {
    // pending
    to_perform: ['i.actual_end IS NULL AND i.quantity > 0', 'COALESCE(i.sched_start, o.order_date)'],
    to_report: ['i.actual_end IS NOT NULL AND r.id IS NULL AND COALESCE((SELECT s.generate_report FROM services s WHERE s.id=i.service_id),1)=1', 'i.actual_end'],
    to_approve: ["r.id IS NOT NULL AND r.status <> 'approved'", 'r.report_date'],
    to_deliver: ["r.status='approved' AND r.delivered=0", 'r.approved_at'],
    to_invoice: ['i.actual_end IS NOT NULL AND i.invoiced=0', 'i.actual_end'],
    // completed
    performed: ['i.actual_end IS NOT NULL', 'i.actual_end'],
    reported: ['r.id IS NOT NULL', 'r.report_date'],
    approved: ["r.status='approved'", 'r.approved_at'],
    delivered: ['r.delivered=1', '(SELECT d.delivery_date FROM delivery_lines dl JOIN deliveries d ON d.id=dl.delivery_id WHERE dl.report_id=r.id)'],
    invoiced: ['i.invoiced=1', "(SELECT v.inv_date FROM invoice_lines il JOIN invoices v ON v.id=il.invoice_id WHERE il.order_item_id=i.id)"],
  };
  get('/api/centre/:kind', (req) => {
    const def = CENTRE[req.params.kind];
    if (!def) throw new HttpError(400, 'Unknown report type');
    const [cond, dateCol] = def;
    const r = dateRange(dateCol, req.query.from, req.query.to);
    const rows = q.all(`${CENTRE_SEL} WHERE ${cond}${r.sql} ORDER BY ${dateCol} DESC, i.id DESC LIMIT 5000`, ...r.args);
    return { rows, total_amount: D.round2(rows.reduce((s, x) => s + (x.amount || 0), 0)) };
  });
  get('/api/centre-counts/all', () => {
    const out = {};
    for (const k of ['to_perform', 'to_report', 'to_approve', 'to_deliver', 'to_invoice']) {
      const x = q.get(`SELECT COUNT(*) n, COALESCE(SUM(COALESCE(i.actual_qty,i.quantity)*i.unit_price),0) amount FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN reports r ON r.item_id=i.id WHERE ${CENTRE[k][0]}`);
      out[k] = { count: x.n, amount: D.round2(x.amount) };
    }
    return out;
  });

  // ----- dashboards -----
  get('/api/dashboard', (req) => {
    const to = req.query.to || D.today();
    const from = req.query.from || new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    const qr = dateRange('x.quote_date', from, to), orr = dateRange('o.order_date', from, to), ir = dateRange('v.inv_date', from, to), rr = dateRange('r.report_date', from, to);
    const quoteStatus = q.all(`SELECT x.status, COUNT(*) n, COALESCE(SUM(x.total),0) value FROM quotations x WHERE x.is_latest=1${qr.sql} GROUP BY x.status`, ...qr.args);
    const monthly = q.all(`SELECT m, SUM(q) quoted, SUM(s) sales FROM (
        SELECT substr(x.quote_date,1,7) m, x.total q, 0 s FROM quotations x WHERE x.is_latest=1 AND x.status NOT IN ('draft','declined')${qr.sql}
        UNION ALL SELECT substr(v.inv_date,1,7), 0, v.total FROM invoices v WHERE v.status='approved'${ir.sql}) GROUP BY m ORDER BY m`, ...qr.args, ...ir.args);
    const byCustomer = q.all(`SELECT c.name customer, ROUND(SUM(v.subtotal - v.discount_amount),2) sales, COUNT(*) invoices FROM invoices v JOIN projects p ON p.id=v.project_id JOIN customers c ON c.id=p.customer_id WHERE v.status='approved'${ir.sql} GROUP BY c.id ORDER BY sales DESC LIMIT 8`, ...ir.args);
    const byService = q.all(`SELECT i.service_group grp, ROUND(SUM(l.line_total),2) sales, ROUND(SUM(l.quantity),1) qty FROM invoice_lines l JOIN invoices v ON v.id=l.invoice_id JOIN order_items i ON i.id=l.order_item_id WHERE v.status='approved'${ir.sql} GROUP BY i.service_group ORDER BY sales DESC`, ...ir.args);
    const reportStatus = q.all(`SELECT r.status, COUNT(*) n FROM reports r WHERE 1=1${rr.sql} GROUP BY r.status`, ...rr.args);
    const reportsByUser = q.all(`SELECT r.created_by user, COUNT(*) created, SUM(r.status IN ('submitted','checked','approved')) submitted, SUM(r.status IN ('checked','approved')) checked, SUM(r.status='approved') approved FROM reports r WHERE 1=1${rr.sql} GROUP BY r.created_by ORDER BY created DESC`, ...rr.args);
    const perf = q.all(`SELECT e.first_name || ' ' || e.last_name name, COUNT(*) activities, ROUND(SUM(COALESCE(i.actual_qty,i.quantity)*i.unit_price),2) value FROM order_items i JOIN employees e ON e.id=i.performed_by WHERE i.actual_end IS NOT NULL AND i.actual_end >= ? AND i.actual_end <= ? GROUP BY e.id ORDER BY value DESC LIMIT 8`, from, to);
    const ordersAgg = q.get(`SELECT COUNT(*) n, COALESCE(SUM((SELECT SUM(i.quantity*i.unit_price) FROM order_items i WHERE i.order_id=o.id)),0) value FROM orders o WHERE 1=1${orr.sql}`, ...orr.args);
    const sales = q.get(`SELECT COALESCE(SUM(v.total),0) total, COALESCE(SUM(v.subtotal-v.discount_amount),0) net, COUNT(*) n FROM invoices v WHERE v.status='approved'${ir.sql}`, ...ir.args);
    const quoted = q.get(`SELECT COUNT(*) n, COALESCE(SUM(x.total),0) value FROM quotations x WHERE x.is_latest=1 AND x.status NOT IN ('draft')${qr.sql}`, ...qr.args);
    const confirmed = q.get(`SELECT COUNT(*) n, COALESCE(SUM(x.total),0) value FROM quotations x WHERE x.is_latest=1 AND x.status IN ('confirmed','part_confirmed')${qr.sql}`, ...qr.args);
    const calDue = q.all("SELECT id, description, asset_tag, next_cal FROM equipment WHERE status='Active' AND next_cal IS NOT NULL AND next_cal <= date('now','+45 day') ORDER BY next_cal LIMIT 6");
    const pipeline = {};
    for (const k of ['to_perform', 'to_report', 'to_approve', 'to_deliver', 'to_invoice']) {
      const x = q.get(`SELECT COUNT(*) n, COALESCE(SUM(COALESCE(i.actual_qty,i.quantity)*i.unit_price),0) amount FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN reports r ON r.item_id=i.id WHERE ${CENTRE[k][0]}`);
      pipeline[k] = { count: x.n, amount: D.round2(x.amount) };
    }
    const rec = q.get(`SELECT COALESCE(SUM(v.total - COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0)),0) outstanding,
        COALESCE(SUM(CASE WHEN v.due_date < date('now') THEN v.total - COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0) ELSE 0 END),0) overdue
      FROM invoices v WHERE v.status='approved' AND v.total - COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0) > 0.005`);
    const collected = q.get('SELECT COALESCE(SUM(amount),0) s FROM payments WHERE pay_date >= ? AND pay_date <= ?', from, to).s;
    const collections = q.all("SELECT substr(pay_date,1,7) m, ROUND(SUM(amount),2) amount FROM payments WHERE pay_date >= ? AND pay_date <= ? GROUP BY m ORDER BY m", from, to);
    const eqRows = q.all("SELECT status, next_cal, last_seen FROM equipment");
    const today_ = D.today(), in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const eqHealth = { total: eqRows.length, valid: 0, due: 0, overdue: 0, out: 0, online: 0 };
    for (const e of eqRows) { if (e.status !== 'Active') eqHealth.out++; else if (!e.next_cal || e.next_cal > in30) eqHealth.valid++; else if (e.next_cal >= today_) eqHealth.due++; else eqHealth.overdue++; if (e.last_seen && Date.now() - new Date(e.last_seen.replace(' ', 'T') + 'Z') < 15 * 60e3) eqHealth.online++; }
    const utilization = q.all(`SELECT e.asset_tag, e.description, COUNT(DISTINCT i.actual_end) days FROM activity_equipment ae JOIN equipment e ON e.id=ae.equipment_id JOIN order_items i ON i.id=ae.item_id WHERE i.actual_end >= ? AND i.actual_end <= ? GROUP BY e.id ORDER BY days DESC LIMIT 8`, from, to);
    const dataStats = q.get("SELECT COUNT(*) datasets, COALESCE(SUM(row_count),0) rows FROM datasets");
    const pstat = projectStats(); const states = { completed: 0, in_progress: 0, not_started: 0, opportunity: 0 }; for (const pr of q.all('SELECT id, opportunity FROM projects')) states[pstat(pr).state]++;
    const activity = q.get('SELECT COUNT(*) total, COALESCE(SUM(actual_end IS NOT NULL),0) done FROM order_items WHERE quantity>0');
    return { from, to, activity, projectStates: states, receivables: { outstanding: D.round2(rec.outstanding), overdue: D.round2(rec.overdue), collected: D.round2(collected) }, collections, eqHealth, utilization, dataStats, quoteStatus, monthly, byCustomer, byService, reportStatus, reportsByUser, perf, orders: ordersAgg, sales, quoted, confirmed, calDue, pipeline };
  });

  // global search across main records
  get('/api/search', (req) => {
    const t = `%${String(req.query.q || '').trim().replace(/[%_]/g, '')}%`;
    if (t.length < 4) return [];
    const out = [];
    for (const r of q.all('SELECT id, code, name FROM customers WHERE name LIKE ? OR code LIKE ? LIMIT 5', t, t)) out.push({ type: 'Customer', label: `${r.code} · ${r.name}`, href: `#/customers/${r.id}` });
    for (const r of q.all('SELECT id, code, name FROM projects WHERE name LIKE ? OR code LIKE ? LIMIT 5', t, t)) out.push({ type: 'Project', label: `${r.code} · ${r.name}`, href: `#/projects/${r.id}` });
    for (const r of q.all('SELECT id, number, rev, subject FROM quotations WHERE number LIKE ? OR subject LIKE ? LIMIT 5', t, t)) out.push({ type: 'Quotation', label: `${r.number} rev ${r.rev} · ${r.subject || ''}`, href: `#/quotations/${r.id}` });
    for (const r of q.all('SELECT id, number FROM confirmations WHERE number LIKE ? OR po_number LIKE ? LIMIT 5', t, t)) out.push({ type: 'Confirmation', label: r.number, href: `#/confirmations/${r.id}` });
    for (const r of q.all('SELECT id, number FROM orders WHERE number LIKE ? LIMIT 5', t)) out.push({ type: 'Order', label: r.number, href: `#/orders/${r.id}` });
    for (const r of q.all('SELECT r.id, r.number, r.title FROM reports r WHERE r.number LIKE ? OR r.title LIKE ? LIMIT 5', t, t)) out.push({ type: 'Report', label: `${r.number} · ${r.title || ''}`, href: `#/reports/${r.id}` });
    for (const r of q.all('SELECT id, number FROM invoices WHERE number LIKE ? OR tax_invoice_no LIKE ? LIMIT 5', t, t)) out.push({ type: 'Invoice', label: r.number, href: `#/invoices/${r.id}` });
    for (const r of q.all('SELECT id, number FROM deliveries WHERE number LIKE ? LIMIT 5', t)) out.push({ type: 'Delivery', label: r.number, href: `#/deliveries/${r.id}` });
    return out.slice(0, 30);
  });
}

module.exports = { mount, LOOKUPS, projectStats };
