// Ribbon navigation: the same tabs and buttons as the original LIMS terminal (General, Materials Testing, Geotechnical Investigation,
// Calibration, Configuration & Settings, Fleet Manager, Dashboards, Security, Options).
// item: [label, route, icon, tone, {badge, cap, admin, action}]
const I = (label, route, icon, tone, o = {}) => ({ label, route, icon, tone, ...o });

export const RIBBON = [
  { tab: 'General', groups: [
    { cap: 'Master data', items: [I('Customers', 'customers', 'users', 'orange'), I('Projects', 'projects', 'folder', 'amber'), I('Contacts', 'contacts', 'user', 'pink'), I('Suppliers', 'masters/supplier', 'cart', 'slate'), I('Manufacturers', 'masters/manufacturer', 'building', 'slate')] },
    { cap: 'Transactions', items: [I('Inquiries', 'inquiries', 'help', 'blue'), I('Quotations', 'quotations', 'file', 'amber'), I('Confirmations', 'confirmations', 'check', 'green'), I('Invoices', 'invoices', 'receipt', 'blue'), I('Financial Transactions', 'financial', 'dollar', 'green'),
      I('Deliveries', 'deliveries', 'truck', 'orange'), I('Field Reports', 'field-reports', 'pen', 'teal'), I('Work Tasks', 'tasks', 'listcheck', 'purple'), I('Quality Control', 'quality', 'award', 'red'), I('Mail Campaigns', 'campaigns', 'mail', 'blue')] },
    { cap: 'Approvals', items: [I('Report Approval Activities', 'report-approvals', 'check', 'green', { badge: 'reports' }), I('Quotation Approval Activities', 'quote-approvals', 'inbox', 'amber', { badge: 'quotes' })] },
    { cap: 'Documents', items: [I('My Files', 'my-files', 'folder', 'orange'), I('Archive', 'archive', 'archive', 'slate')] },
    { cap: 'Help', items: [I('Deep Search', 'search', 'search', 'slate'), I('Ask Me', 'help', 'help', 'amber'), I('Update', 'update', 'refresh', 'green')] },
    { cap: 'User actions', items: [I('Log off', 'logout', 'logout', 'red', { action: 'logout' }), I('Change Password', 'profile', 'key', 'amber')] },
  ] },
  { tab: 'Materials Testing', groups: [
    { cap: 'Orders & samples', items: [I('Orders', 'orders?cat=lab', 'clip', 'amber'), I('Samples', 'samples', 'flask', 'teal', { badge: 'lab' }), I('Results Review', 'lab-review', 'check', 'green', { badge: 'review' })] },
    { cap: 'Concrete', items: [I('Concrete Crushing Orders Registration', 'concrete-crushing/register', 'cube', 'slate'), I('Concrete Crushing Testing Reporting', 'concrete-crushing/testing', 'gauge', 'blue')] },
    { cap: 'In-situ density', items: [I('Insitu Sand Cone Method', 'field-tests/sand_cone', 'cone', 'red'), I('Insitu Soil Density Gauge Method', 'field-tests/density_gauge', 'gauge', 'blue'), I('Schedule Insitu Nuclear Density Gauge Method', 'field-tests/nuclear_gauge/schedule', 'cal', 'red'), I('Insitu Nuclear Density Gauge Method', 'field-tests/nuclear_gauge', 'radio', 'blue')] },
    { cap: 'Monitoring', items: [I('Pouring of Freshly Concrete Mixes', 'field-tests/concrete_pour', 'hard', 'amber'), I('Asphalt Monitoring', 'field-tests/asphalt', 'road', 'slate'), I('Mixes Analysis', 'mixes-analysis', 'chart', 'blue')] },
    { cap: 'Programs', items: [I('Daily Testing Program', 'daily-program', 'listcheck', 'orange'), I('Incomplete Activities', 'activities/incomplete', 'clock', 'amber'), I('Complete Activities (Report Generation)', 'activities/complete', 'activity', 'green'), I('Activity Schedule', 'schedule', 'cal', 'red')] },
    { cap: 'Samples store', items: [I('Disposal Program', 'disposal', 'cal', 'orange'), I('Dispose Samples', 'disposal/dispose', 'trash', 'red'), I('Sample Preferences', 'sample-preferences', 'sliders', 'slate'), I('Material Sources', 'masters/material_source', 'mountain', 'amber')] },
  ] },
  { tab: 'Geotechnical Investigation', groups: [
    { cap: 'Orders', items: [I('Geotechnical Orders', 'orders', 'clip', 'amber'), I('Activity Board', 'board', 'grid', 'blue')] },
    { cap: 'Scheduling', items: [I('Schedules', 'schedules', 'clock', 'red'), I('Schedules Calendar', 'schedule', 'cal', 'red')] },
    { cap: 'Drilling', items: [I('Drilling Tasks', 'drilling', 'drill', 'amber'), I('Drilling Analysis', 'drilling-analysis', 'chart2', 'blue')] },
    { cap: 'Design', items: [I('Geotechnical Parameter Design', 'design-params', 'mountain', 'slate')] },
    { cap: 'Data', items: [I('Field Data Library', 'datasets', 'waves', 'teal')] },
  ] },
  { tab: 'Calibration', groups: [
    { cap: 'Equipment', items: [I('Equipment Register', 'equipment', 'tool', 'blue', { badge: 'cal' }), I('Calibration Schedule', 'calibration', 'cal', 'orange'), I('Calibration Records', 'calibration/records', 'award', 'green'), I('Maintenance Plan', 'calibration/maintenance', 'hammer', 'amber')] },
    { cap: 'Connectivity', items: [I('Instrument Hub', 'instruments', 'radio', 'teal', { cap: 'config' }), I('Field Data Library', 'datasets', 'waves', 'purple')] },
  ] },
  { tab: 'Configuration & Settings', groups: [
    { cap: 'Organization', items: [I('Business Units', 'masters/business_unit', 'building', 'slate'), I('Laboratories & Locations', 'masters/laboratory', 'pin', 'orange'), I('Departments', 'masters/department', 'briefcase', 'amber'), I('Employees', 'employees', 'users', 'blue'), I('Categories', 'masters/category', 'layers', 'purple')] },
    { cap: 'Catalog & design', items: [I('Test & Service Catalog', 'services', 'package', 'amber'), I('Equipment', 'equipment', 'gauge', 'slate'), I('Templates', 'masters/template', 'file', 'blue'), I('Lookups', 'lookups', 'search', 'slate', { cap: 'config' }), I('Currencies', 'masters/currency', 'dollar', 'green'), I('Design Reports & Dashboards', 'report-designer', 'layout', 'purple')] },
    { cap: 'Security', items: [I("Edit User's Permissions", 'permissions', 'shield', 'blue', { cap: 'config' }), I('Enable/Disable Users', 'users', 'user', 'green', { cap: 'config' })] },
  ] },
  { tab: 'Fleet Manager', groups: [{ cap: 'Fleet', items: [I('Vehicles', 'fleet', 'car', 'blue'), I('Fuel Log & Fillups', 'fuel', 'fuel', 'red')] }] },
  { tab: 'Reports', groups: [
    { cap: 'Report centre', items: [I('Report Centre', 'rpt', 'report', 'teal'), I('Saved Reports', 'rpt/saved', 'archive', 'slate'), I('Design Your Own', 'report-designer', 'layout', 'purple')] },
    { cap: 'Business', items: [I('Project Status', 'rpt/project-status', 'folder', 'amber'), I('Invoice Register', 'rpt/invoice-register', 'receipt', 'blue'), I('Receivables Ageing', 'rpt/receivables-aging', 'dollar', 'green'), I('Quotation Register', 'rpt/quotation-register', 'file', 'amber'), I('Activity Register', 'rpt/activity-register', 'clip', 'orange')] },
    { cap: 'Lab & equipment', items: [I('Sample Register', 'rpt/sample-register', 'flask', 'teal'), I('Test Results', 'rpt/test-results', 'test', 'purple'), I('Equipment Register', 'rpt/equipment-register', 'gauge', 'slate'), I('Calibration Due', 'rpt/calibration-due', 'cal', 'red'), I('NCR Register', 'rpt/ncr-register', 'award', 'red')] },
  ] },
  { tab: 'Dashboards', groups: [
    { cap: 'My department', items: [I('My Department Quotations', 'dash/quotations/my', 'pie', 'blue'), I('My Department Quotation Approval', 'dash/quote_approval/my', 'pie', 'amber'), I('My Department Orders', 'dash/orders/my', 'pie', 'green'), I('My Department Scheduling & Testing', 'dash/scheduling/my', 'pie', 'red'),
      I('My Department Sales', 'dash/sales/my', 'pie', 'teal'), I('My Department Reporting', 'dash/reporting/my', 'pie', 'purple'), I('My Department Approval Analysis', 'dash/approval_analysis/my', 'pie', 'pink')] },
    { cap: 'All departments', items: [I('All Departments Quotations', 'dash/quotations/all', 'chart', 'blue'), I('All Departments Quotation Approval', 'dash/quote_approval/all', 'chart', 'amber'), I('All Departments Orders', 'dash/orders/all', 'chart', 'green'), I('All Departments Scheduling & Testing', 'dash/scheduling/all', 'chart', 'red'),
      I('All Departments Sales', 'dash/sales/all', 'chart', 'teal'), I('All Departments Reporting', 'dash/reporting/all', 'chart', 'purple'), I('All Departments Approval Analysis', 'dash/approval_analysis/all', 'chart', 'pink')] },
  ] },
  { tab: 'Security', groups: [{ cap: 'Access control', items: [I('Security Centre', 'security', 'shield', 'red'), I('Users', 'users', 'users', 'blue', { cap: 'config' }), I('Roles & Permissions', 'permissions', 'shield', 'green', { cap: 'config' }), I('Login History', 'login-history', 'clock', 'amber', { cap: 'config' }), I('Active Sessions', 'sessions', 'wifi', 'teal', { admin: true }), I('Audit Log', 'audit', 'eye', 'slate', { cap: 'config' })] }] },
  { tab: 'Options', groups: [{ cap: 'System', items: [I('Preferences', 'preferences', 'sliders', 'blue'), I('Company Settings', 'settings', 'building', 'amber', { cap: 'config' }), I('Lookups', 'lookups', 'search', 'slate', { cap: 'config' }), I('Backup & System', 'update', 'database', 'green'), I('About Alpha', 'update/about', 'info', 'slate')] }] },
];

export const flatItems = () => RIBBON.flatMap((t, ti) => t.groups.flatMap((g) => g.items.map((it) => ({ ...it, tabIndex: ti, tab: t.tab }))));

// score how well an item's route matches the current location (higher = better)
export function matchScore(item, args) {
  const [path, qs = ''] = item.route.split('?');
  const segs = path.split('/');
  if (segs[0] !== args.name) return 0;
  let score = 1;
  for (let i = 1; i < segs.length; i++) { if (args.segs[i - 1] === segs[i]) score += 2; else return 0; }
  if (qs) { for (const [k, v] of new URLSearchParams(qs)) { if (args.query[k] === v) score += 2; else return 0; } }
  else if (args.name === 'orders' && args.query.cat) return 0;
  else if (args.name === 'projects' && args.query.state) return 0;
  return score;
}

// ---------- Alpha's own sidebar navigation (default layout) ----------
// group: {id, title, icon, tone, items}; item: [label, route, icon, opts] or {sub: 'heading'}
const S = (label, route, icon, o = {}) => ({ label, route, icon, ...o });
export const SIDEBAR = [
  { id: 'overview', title: 'Overview', icon: 'home', tone: 'primary', items: [S('Dashboard', 'dashboard', 'home'), S('My tasks', 'tasks', 'listcheck'), S('Incomplete activities', 'activities/incomplete', 'clock'), S('Complete activities', 'activities/complete', 'activity')] },
  { id: 'sales', title: 'Clients & sales', icon: 'users', tone: 'orange', items: [S('Customers', 'customers', 'users'), S('Contacts', 'contacts', 'user'), S('Projects', 'projects', 'folder'), S('Completed projects', 'projects?state=completed', 'check'), S('Incomplete projects', 'projects?state=incomplete', 'clock'), S('Inquiries', 'inquiries', 'help'), S('Quotations', 'quotations', 'file'), S('Confirmations', 'confirmations', 'check'), S('Email campaigns', 'campaigns', 'mail')] },
  { id: 'delivery', title: 'Project delivery', icon: 'clip', tone: 'blue', items: [S('Orders & activities', 'orders', 'clip'), S('Activity board', 'board', 'grid'), S('Crew calendar', 'schedule', 'cal'), S('Planning list', 'schedules', 'clock'), S('Field reports', 'field-reports', 'pen'), S('Drilling', 'drilling', 'drill'), S('Drilling analysis', 'drilling-analysis', 'chart2'), S('Design parameters', 'design-params', 'mountain'),
    S('Reports', 'reports', 'layers'), S('Deliveries', 'deliveries', 'truck')] },
  { id: 'lab', title: 'Laboratory', icon: 'flask', tone: 'teal', items: [S('Samples', 'samples', 'flask', { badge: 'lab' }), S('Results review', 'lab-review', 'check', { badge: 'review' }), S('Lab orders', 'orders?cat=lab', 'clip'), S('Daily program', 'daily-program', 'listcheck'), { sub: 'Concrete & materials' }, S('Concrete crushing', 'concrete-crushing/testing', 'gauge'), S('Register specimens', 'concrete-crushing/register', 'cube'), S('Fresh concrete pours', 'field-tests/concrete_pour', 'hard'), S('Asphalt monitoring', 'field-tests/asphalt', 'road'), S('Mix analysis', 'mixes-analysis', 'chart'),
    { sub: 'In-situ density' }, S('Sand cone', 'field-tests/sand_cone', 'cone'), S('Density gauge', 'field-tests/density_gauge', 'gauge'), S('Nuclear gauge', 'field-tests/nuclear_gauge', 'radio'), S('Nuclear gauge schedule', 'field-tests/nuclear_gauge/schedule', 'cal'), { sub: 'Sample store' }, S('Disposal program', 'disposal', 'cal'), S('Dispose samples', 'disposal/dispose', 'trash'), S('Sample preferences', 'sample-preferences', 'sliders'), S('Material sources', 'masters/material_source', 'mountain')] },
  { id: 'instruments', title: 'Equipment & data', icon: 'gauge', tone: 'purple', items: [S('Equipment register', 'equipment', 'tool', { badge: 'cal' }), S('Calibration schedule', 'calibration', 'cal'), S('Calibration records', 'calibration/records', 'award'), S('Maintenance plan', 'calibration/maintenance', 'hammer'), S('Instrument hub', 'instruments', 'radio', { cap: 'config' }), S('Field data library', 'datasets', 'waves')] },
  { id: 'quality', title: 'Approvals & quality', icon: 'award', tone: 'red', items: [S('Quotation approvals', 'quote-approvals', 'inbox', { badge: 'quotes' }), S('Report approvals', 'report-approvals', 'check', { badge: 'reports' }), S('Quality control', 'quality', 'award')] },
  { id: 'finance', title: 'Finance', icon: 'dollar', tone: 'green', items: [S('Financial transactions', 'financial', 'dollar'), S('Tax invoices', 'invoices', 'receipt')] },
  { id: 'fleet', title: 'Fleet', icon: 'car', tone: 'amber', items: [S('Vehicles', 'fleet', 'car'), S('Fuel log', 'fuel', 'fuel')] },
  { id: 'reports', title: 'Reports', icon: 'report', tone: 'teal', items: [S('Report centre', 'rpt', 'report'), S('Saved reports', 'rpt/saved', 'archive'), S('Sales & finance', 'rpt?m=Finance', 'dollar'), S('Projects & orders', 'rpt?m=Projects', 'folder'), S('Field & lab work', 'rpt?m=Field %26 lab activities', 'clip'), S('Laboratory', 'rpt?m=Laboratory', 'flask'), S('Equipment & calibration', 'rpt?m=Equipment %26 calibration', 'gauge'), S('Quality & fleet', 'rpt?m=Quality', 'award')] },
  { id: 'analytics', title: 'Analytics', icon: 'pie', tone: 'pink', items: [S('Quotations', 'dash/quotations', 'pie'), S('Quotation approval', 'dash/quote_approval', 'pie'), S('Orders', 'dash/orders', 'pie'), S('Scheduling & testing', 'dash/scheduling', 'pie'), S('Sales', 'dash/sales', 'pie'), S('Reporting', 'dash/reporting', 'pie'), S('Approval analysis', 'dash/approval_analysis', 'pie')] },
  { id: 'library', title: 'Library & help', icon: 'archive', tone: 'slate', items: [S('My files', 'my-files', 'folder'), S('Archive', 'archive', 'archive'), S('Deep search', 'search', 'search'), S('Help center', 'help', 'help'), S('Updates & backup', 'update', 'database')] },
  { id: 'admin', title: 'Administration', icon: 'sliders', tone: 'slate', items: [S('Employees', 'employees', 'users'), S('Service catalog', 'services', 'package'), S('Suppliers', 'masters/supplier', 'cart'), S('Manufacturers', 'masters/manufacturer', 'building'), S('Business units', 'masters/business_unit', 'building'), S('Labs & locations', 'masters/laboratory', 'pin'), S('Departments', 'masters/department', 'briefcase'), S('Categories', 'masters/category', 'layers'), S('Templates', 'masters/template', 'file'), S('Currencies', 'masters/currency', 'dollar'), S('Lookups', 'lookups', 'search', { cap: 'config' }), S('Report designer', 'report-designer', 'layout'),
    { sub: 'Security' }, S('Users', 'users', 'users', { cap: 'config' }), S('Security centre', 'security', 'shield'), S('Permissions', 'permissions', 'shield', { cap: 'config' }), S('Login history', 'login-history', 'clock', { cap: 'config' }), S('Active sessions', 'sessions', 'wifi', { admin: true }), S('Audit log', 'audit', 'eye', { cap: 'config' }), { sub: 'Settings' }, S('Company settings', 'settings', 'building', { cap: 'config' }), S('Preferences', 'preferences', 'palette')] },
];
export const sideItems = () => SIDEBAR.flatMap((g) => g.items.filter((i) => i.route).map((i) => ({ ...i, group: g.title, groupId: g.id, tabIndex: -1, tab: g.title })));
