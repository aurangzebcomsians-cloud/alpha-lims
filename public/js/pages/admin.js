// Administration: users & roles, activity log, company settings, my account.
import { h, icon, get, post, put, del, toast, fail, fdt, ago, confirmBox } from '../util.js';
import { grid } from '../grid.js';
import { form, modalForm } from '../form.js';
import { state, can, refreshMeta, prefs, applyTheme, reroute } from '../state.js';
import { pageHead, btn, card, alertBox, kpiCard } from '../ui.js';
import { themeControls } from '../theme.js';

const ROLE_DESC = {
  admin: 'Everything, including users and settings', manager: 'Final approvals (quotations, reports, confirmations, deliveries) and configuration', checker: 'Checks quotations and reports (first approval step)',
  engineer: 'Creates quotations, orders, reports, deliveries and bills of quantity', finance: 'Approves bills of quantity and issues tax invoices', viewer: 'Read-only access',
};

async function users(root) {
  const isAdmin = state.me.role === 'admin';
  const roles = Object.entries(state.meta.roles).map(([v, l]) => ({ value: v, label: l }));
  const extra = async () => Object.fromEntries((await get('/api/users-extra')).map((x) => [x.id, x]));
  let ex = await extra();
  const rowsOf = async () => { const [u, e] = await Promise.all([get('/api/users'), extra()]); ex = e; return u.map((r) => ({ ...r, employee_name: (ex[r.id] || {}).employee_name, phone: (ex[r.id] || {}).phone })); };
  const empOpts = state.meta.employees.map((e) => ({ value: e.id, label: e.name + (e.title ? ` (${e.title})` : '') }));
  const open = (u, done) => modalForm({
    title: u ? `Edit user · ${u.username}` : 'Add user', size: 'wide', values: u ? { ...u, employee_id: (ex[u.id] || {}).employee_id, phone: (ex[u.id] || {}).phone } : { role: 'engineer' },
    fields: [{ type: 'section', label: 'Sign-in' }, { key: 'username', label: 'User name', required: true, readonly: !!u, hint: '3-40 letters, digits, dot, dash or underscore' }, { key: 'password', label: u ? 'New password (leave empty to keep)' : 'Password', type: 'text', required: !u, hint: 'At least 8 characters', span: 3 }, ...(u ? [{ key: 'active', label: 'Enabled (can sign in)', type: 'checkbox' }] : []),
      { type: 'section', label: 'Person and access' }, { key: 'full_name', label: 'Full name', required: true, span: 3 }, { key: 'role', label: 'Role', type: 'select', options: roles, required: true, default: 'engineer', hint: ROLE_DESC.engineer },
      { key: 'employee_id', label: 'Employee record', type: 'combo', options: empOpts, span: 3, hint: 'Links the account to the employee (signatures, "my tasks")' }, { key: 'email', label: 'Email', type: 'email' }, { key: 'phone', label: 'Phone', type: 'tel' }],
    onSubmit: async (v) => {
      const { employee_id, phone, ...main } = v; let id = u && u.id;
      if (u) { const { username, ...rest } = main; if (!rest.password) delete rest.password; await put('/api/users/' + u.id, rest); } else { const r = await post('/api/users', main); id = r.id; }
      await put(`/api/users/${id}/profile`, { employee_id, phone }); toast('User saved'); done();
    },
  });
  const toggle = async (r, on) => { try { await post(`/api/users/${r.id}/enable`, { active: on }); toast(on ? `${r.username} enabled` : `${r.username} disabled`); g.reload(); } catch (e) { fail(e); } };
  const g = grid({
    rows: await rowsOf(), exportName: 'users', onOpen: isAdmin ? (r) => open(r, () => g.reload()) : null, rowClass: (r) => (r.active ? '' : 'row-dim'),
    columns: [{ key: 'username', label: 'User name', cls: 'mono', render: (r) => h('b', {}, r.username) }, { key: 'full_name', label: 'Full name', w: 190 }, { key: 'role', label: 'Role', value: (r) => state.meta.roles[r.role] }, { key: 'employee_name', label: 'Employee' }, { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' },
      { key: 'active', label: 'Status', value: (r) => (r.active ? 'Enabled' : 'Disabled'), render: (r) => h('span', { class: 'chip ' + (r.active ? 'green' : 'gray') }, r.active ? 'Enabled' : 'Disabled') }, { key: 'last_login', label: 'Last login', value: (r) => fdt(r.last_login) },
      { key: 'x', label: 'Enable / disable', nofilter: true, noexport: true, render: (r) => (isAdmin && r.id !== state.me.id ? h('label', { class: 'switch', title: r.active ? 'Click to disable this user' : 'Click to enable this user' }, h('input', { type: 'checkbox', checked: !!r.active, onchange: (e) => toggle(r, e.target.checked) }), h('i')) : null) }],
    toolbar: [isAdmin ? btn('Add user', 'plus', () => open(null, () => g.reload()), 'primary') : null],
  });
  g.reload = async () => g.setRows(await rowsOf());
  const all = g.visible();
  root.append(pageHead({ title: 'Users, roles & access', sub: 'Who can sign in and what they can do. Disable a user to stop access at once without deleting the history. Every action is recorded in the activity log with the user name.' }),
    h('div', { class: 'grid4', style: { marginBottom: '14px' } }, kpiCard('Users', all.length, `${all.filter((r) => r.active).length} enabled`, 'blue'), kpiCard('Disabled', all.filter((r) => !r.active).length, 'cannot sign in', 'slate'), kpiCard('Administrators', all.filter((r) => r.role === 'admin' && r.active).length, 'at least one must stay enabled', 'red'), kpiCard('Not linked to an employee', all.filter((r) => !r.employee_name).length, 'link them in the user form', 'orange')),
    g.el, card('Roles', h('div', { class: 'grid3' }, Object.entries(state.meta.roles).map(([k, l]) => h('div', {}, h('b', {}, l), h('div', { class: 'muted' }, ROLE_DESC[k])))), { cls: '' }));
  root.lastChild.style.marginTop = '16px';
}

async function audit(root) {
  const g = grid({
    rows: await get('/api/audit?limit=1000'), exportName: 'activity-log', pageSize: 50,
    columns: [{ key: 'ts', label: 'When (UTC)', w: 150, value: (r) => fdt(r.ts) }, { key: 'username', label: 'User' }, { key: 'action', label: 'Action' }, { key: 'entity', label: 'Record type' }, { key: 'entity_id', label: 'ID' }, { key: 'detail', label: 'Detail', w: 260 }, { key: 'ip', label: 'From', cls: 'mono' }],
  });
  g.reload = async () => g.setRows(await get('/api/audit?limit=1000'));
  root.append(pageHead({ title: 'Activity log', sub: 'Who created, changed, approved or deleted what, and from where. The last 1,000 events.' }), g.el);
}

async function settings(root) {
  const x = await get('/api/x-settings');
  const f = form([
    { type: 'section', label: 'Company identity (printed on every document)' },
    { key: 'company_name', label: 'Company name', required: true, span: 3 }, { key: 'company_name_ar', label: 'Company name (Arabic)', span: 3, placeholder: 'اسم الشركة' },
    { key: 'company_vat', label: 'VAT registration no.', hint: '15 digits' }, { key: 'company_cr', label: 'Commercial registration no.' }, { key: 'working_week', label: 'Working week', type: 'select', options: ['Sun-Thu', 'Mon-Fri', 'Mon-Sat', 'Sat-Thu'], allowEmpty: false },
    { key: 'company_address', label: 'Address', span: 6 }, { key: 'company_phone', label: 'Phone', span: 2 }, { key: 'company_email', label: 'Email', type: 'email', span: 2 }, { key: 'company_website', label: 'Website', span: 2 },
    { type: 'section', label: 'Documents' },
    { key: 'default_conditions', label: 'Default quotation terms & conditions', type: 'textarea', rows: 8, span: 6, hint: 'New quotations start with this text; it can be edited per quotation.' },
    { key: 'bank_details', label: 'Bank details (for payment instructions)', type: 'textarea', rows: 3, span: 3 }, { key: 'report_footer', label: 'Report footer / disclaimer', type: 'textarea', rows: 3, span: 3 },
    { type: 'section', label: 'Reminders and laboratory policy' },
    { key: 'reminder_days', label: 'Reminder window (days)', type: 'number', min: 1, max: 365, hint: 'Calibration, maintenance, licence and insurance reminders appear this many days before they are due' },
    { key: 'require_equipment', label: 'Require the instruments used before an activity can be completed (traceability policy)', type: 'checkbox', span: 4 },
  ], { ...x, require_equipment: x.require_equipment === '1' });
  root.append(pageHead({ title: 'Company settings', sub: 'Shown on printed quotations, invoices, delivery receipts and reports, and used by reminders and policies.' }), card(null, h('div', { class: 'cfg-company' }, f.el, h('div', { class: 'row', style: { marginTop: '14px' } }, btn('Save settings', 'check', async () => { try { const v = f.get(); await put('/api/x-settings', { ...v, require_equipment: v.require_equipment ? '1' : '0', reminder_days: v.reminder_days || 30 }); await refreshMeta(); toast('Settings saved'); } catch (e) { fail(e); } }, 'primary')))));
}

async function profile(root) {
  const f = form([{ key: 'current', label: 'Current password', type: 'password', required: true, span: 3 }, { key: 'password', label: 'New password', type: 'password', required: true, span: 3, hint: 'At least 8 characters' }, { key: 'confirm', label: 'Repeat new password', type: 'password', required: true, span: 3 }], {});
  root.append(pageHead({ title: 'My account', sub: `${state.me.full_name} · ${state.me.username} · ${state.me.role_label}` }),
    card('Change password', h('div', {}, f.el, h('div', { style: { marginTop: '14px' } }, btn('Update password', 'key', async () => { try { const v = f.get(); if (v.password !== v.confirm) throw new Error('The two new passwords do not match'); await post('/api/me/password', { current: v.current, password: v.password }); toast('Password updated'); location.hash = '#/dashboard'; } catch (e) { fail(e); } }, 'primary')))));
}


async function permissions(root) {
  const d = await get('/api/role-caps');
  const isAdmin = state.me.role === 'admin';
  const reload = () => reroute();
  const tb = h('tbody', {}, d.caps.map((c) => h('tr', {}, h('td', {}, h('b', {}, c.label), h('div', { class: 'muted mono', style: { fontSize: '11px' } }, c.key)), ...d.roles.map((r) => h('td', { class: 'center' }, h('input', { type: 'checkbox', checked: d.matrix[r.key][c.key], disabled: !isAdmin || r.locked, onchange: async (e) => { try { await put('/api/role-caps', { role: r.key, cap: c.key, allowed: e.target.checked }); toast('Permission updated'); } catch (er) { fail(er); e.target.checked = !e.target.checked; } } }))))));
  root.append(pageHead({ title: "Edit user's permissions", sub: 'What each role can do. Changes apply the next time a user opens a page. Administrators always have every permission.', actions: [isAdmin ? btn('Reset to defaults', 'undo', async () => { if (await confirmBox('Reset permissions', 'Restore the default permissions for every role?', { okLabel: 'Reset' })) { try { await post('/api/role-caps/reset'); toast('Permissions reset'); reload(); } catch (e) { fail(e); } } }) : null] }),
    isAdmin ? null : alertBox('info', icon('info'), 'Only administrators can change permissions. You can view the current matrix.'),
    card(null, h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, h('th', {}, 'Permission'), ...d.roles.map((r) => h('th', { class: 'center' }, r.label)))), tb)), { flush: true }));
}
async function loginHistory(root) {
  const rows = await get('/api/login-history');
  const g = grid({ rows, exportName: 'login-history', pageSize: 50, columns: [{ key: 'ts', label: 'When (UTC)', value: (r) => fdt(r.ts) }, { key: 'username', label: 'User', render: (r) => h('b', {}, r.username) }, { key: 'action', label: 'Event', render: (r) => h('span', { class: 'chip ' + (r.action === 'login' ? 'green' : r.action === 'login-failed' ? 'red' : 'blue') }, r.action === 'login' ? 'Signed in' : r.action === 'login-failed' ? 'Failed sign-in' : 'Password changed') }, { key: 'ip', label: 'From', cls: 'mono' }] });
  root.append(pageHead({ title: 'Login history', sub: 'Successful and failed sign-ins and password changes. Repeated failures lock an address for a minute.' }), g.el);
}
async function sessionsPage(root) {
  const rows = await get('/api/sessions');
  const g = grid({ rows, filters: false, pageSize: 25, columns: [{ key: 'username', label: 'User', render: (r) => h('b', {}, r.username) }, { key: 'full_name', label: 'Name' }, { key: 'role', label: 'Role', value: (r) => state.meta.roles[r.role] }, { key: 'created_at', label: 'Signed in', value: (r) => ago(r.created_at) }, { key: 'expires', label: 'Expires', value: (r) => fdt(r.expires) },
    { key: 'x', label: '', render: (r) => btn('End session', 'logout', async () => { try { await del('/api/sessions/' + r.id); toast('Session ended'); reroute(); } catch (e) { fail(e); } }, 'sm danger') }] });
  root.append(pageHead({ title: 'Active sessions', sub: 'Everyone currently signed in. End a session to sign that device out.' }), g.el);
}
async function preferencesPage(root) {
  root.append(pageHead({ title: 'Preferences', sub: 'Choose how Alpha looks for you: colour theme, light or dark, header style and row density. Stored in this browser.' }),
    h('div', { class: 'grid2', style: { '--cols': '1fr 1fr' } }, card('Appearance', themeControls()),
      card('Keyboard shortcuts', h('div', { class: 'col' }, [['Ctrl / ⌘ + K', 'Command palette: jump to any page or record'], ['/', 'Start searching'], ['Esc', 'Close dialogs and palette'], ['Ctrl / ⌘ + Enter', 'Post a comment'], ['Column filter ">100"', 'Numeric filtering in any grid'], ['Export CSV', 'Available on every grid']].map(([k, v]) => h('div', { class: 'row' }, h('kbd', { class: 'k' }, k), h('span', { class: 'muted' }, v)))))));
}

export const pages = { users, audit, settings, profile, permissions, 'login-history': loginHistory, sessions: sessionsPage, preferences: preferencesPage };
export default (root, args) => pages[args.name](root);
