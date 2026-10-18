// Security centre: my account (two-factor, password), and for administrators the policy, health checks, users and security events.
import { h, icon, get, post, put, toast, fail, modal, confirmBox, chip, fdt } from '../util.js';
import { grid } from '../grid.js';
import { state, can, reroute } from '../state.js';
import { pageHead, btn, card } from '../ui.js';

export function changePasswordDialog(forced = false) {
  return new Promise((resolve) => {
    const cur = h('input', { class: 'inp', type: 'password', autocomplete: 'current-password', style: { width: '100%' } });
    const p1 = h('input', { class: 'inp', type: 'password', autocomplete: 'new-password', style: { width: '100%' } });
    const p2 = h('input', { class: 'inp', type: 'password', autocomplete: 'new-password', style: { width: '100%' } });
    modal({ title: forced ? 'Choose a new password to continue' : 'Change password', size: 'wide', onClose: () => resolve(false),
      body: h('div', { class: 'col' }, forced ? h('div', { class: 'alert warn' }, 'For your security you must replace your password before using Alpha.') : null,
        h('label', { class: 'lb' }, 'Current password'), cur, h('label', { class: 'lb' }, 'New password'), p1, h('label', { class: 'lb' }, 'Repeat the new password'), p2,
        h('small', { class: 'muted' }, 'Use a long, unique password. Other devices are signed out after the change.')),
      buttons: [{ label: forced ? 'Later' : 'Cancel', onClick: () => {} }, { label: 'Change password', cls: 'primary', onClick: async () => {
        if (p1.value !== p2.value) throw new Error('The two new passwords do not match');
        await post('/api/me/password', { current: cur.value, password: p1.value }); toast('Password changed'); resolve(true); if (forced) reroute(); } }] });
  });
}

export function mfaSetupDialog(forced = false) {
  return new Promise(async (resolve) => {
    let info; try { info = await post('/api/me/mfa/setup'); } catch (e) { fail(e); return resolve(false); }
    const qr = h('div', { class: 'sec-qr' }); qr.innerHTML = info.qr;
    const code = h('input', { class: 'inp', inputmode: 'numeric', placeholder: '6-digit code', autocomplete: 'one-time-code', style: { width: '100%', fontSize: '18px', letterSpacing: '2px', textAlign: 'center' } });
    const body = h('div', { class: 'col' },
      forced ? h('div', { class: 'alert warn' }, 'Two-factor authentication is required for your role. Set it up to continue.') : null,
      h('ol', { class: 'steps' }, h('li', {}, 'Install an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password).'), h('li', {}, 'Scan this QR code, or type the key by hand.'), h('li', {}, 'Enter the 6-digit code it shows and press Turn on.')),
      h('div', { class: 'row', style: { alignItems: 'center', gap: '18px', flexWrap: 'wrap' } }, qr, h('div', {}, h('small', { class: 'muted' }, 'Setup key'), h('div', { class: 'mono', style: { fontSize: '14px', userSelect: 'all', wordBreak: 'break-all' } }, info.secret))),
      h('label', { class: 'lb' }, 'Code from the app'), code);
    modal({ title: 'Turn on two-factor authentication', size: 'wide', body, onClose: () => resolve(false),
      buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Turn on', cls: 'primary', closes: false, onClick: async (ctx) => {
        const r = await post('/api/me/mfa/enable', { code: code.value });
        ctx.close(); showRecovery(r.recovery_codes); resolve(true); } }] });
  });
}
function showRecovery(codes) {
  const text = 'Alpha recovery codes (each works once)\n\n' + codes.join('\n') + '\n';
  modal({ title: 'Save your recovery codes', size: 'wide',
    body: h('div', { class: 'col' }, h('div', { class: 'alert warn' }, 'If you lose your phone these are the only way in. Each code works once. Store them somewhere safe - they are not shown again.'),
      h('div', { class: 'sec-codes' }, codes.map((c) => h('code', {}, c))),
      h('div', { class: 'row' }, btn('Download', 'download', () => { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: 'alpha-recovery-codes.txt' }); document.body.append(a); a.click(); a.remove(); }), btn('Print', 'print', () => { const w = window.open('', '_blank'); if (w) { w.document.write('<pre style="font:16px monospace">' + text + '</pre>'); w.document.close(); w.print(); } }))),
    buttons: [{ label: 'I have saved them', cls: 'primary', onClick: () => { toast('Two-factor authentication is on'); reroute(); } }] });
}

const ROLE_LABEL = { admin: 'Administrator', manager: 'Manager', checker: 'Checker', engineer: 'Engineer', finance: 'Finance', viewer: 'Read-only' };

export default async function render(root) {
  const me = await get('/api/me/security');
  const isAdmin = can('config');
  root.append(pageHead({ title: 'Security centre', sub: 'Protect your account and (for administrators) the whole system: two-factor sign-in, password rules, lockouts and a live health check.', actions: [h('a', { class: 'btn', href: '/guide/Alpha-Security-Scaling-Plan.pdf', target: '_blank', rel: 'noopener' }, icon('report'), 'Security & scaling plan (PDF)')] }));

  // ----- my account -----
  const mine = h('div', { class: 'grid2' },
    card('Two-factor authentication', h('div', { class: 'col' },
      h('div', { class: 'row' }, h('span', { class: 'chip ' + (me.mfa_enabled ? 'green' : 'orange') }, me.mfa_enabled ? 'On' : 'Off'), me.mfa_required ? h('span', { class: 'chip blue' }, 'Required for your role') : null),
      h('p', { class: 'muted', style: { margin: 0 } }, me.mfa_enabled ? `Your account needs a 6-digit code at every sign-in. ${me.recovery_left} recovery code(s) left.` : 'Add a second step to sign-in. Even if your password leaks, nobody can get in without your phone.'),
      me.mfa_enabled ? (me.mfa_required ? null : btn('Turn off', 'x', () => disableMfa(), 'danger')) : btn('Turn on two-factor', 'shield', () => mfaSetupDialog(false).then((ok) => ok && reroute()), 'primary'))),
    card('Password', h('div', { class: 'col' }, h('p', { class: 'muted', style: { margin: 0 } }, `Minimum ${me.min_length} characters${me.profile === 'strict' ? ', mixing upper and lower case, digits and symbols' : ''}. Changing it signs out your other devices.`), btn('Change password', 'key', () => changePasswordDialog(false), ''))));
  root.append(mine);

  if (!isAdmin) return;
  const ov = await get('/api/security/overview');
  const p = ov.policy;
  // ----- score + checks -----
  const checkRows = ov.checks.map((c) => h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '8px' } },
    h('span', { class: 'chip ' + (c.pass ? 'green' : 'red'), style: { minWidth: '44px', justifyContent: 'center' } }, c.pass ? 'OK' : 'Fix'),
    h('div', {}, h('b', {}, c.name), c.pass ? null : h('div', { class: 'muted', style: { fontSize: '12px' } }, c.fix))));
  const healthBody = h('div', { class: 'row gap-l wrap', style: { alignItems: 'flex-start' } }, h('div', { class: 'donut', style: { '--p': ov.score }, 'data-l': ov.score + '%' }), h('div', { class: 'col grow', style: { gap: '6px', minWidth: '280px' } }, checkRows));
  root.append(h('div', { style: { height: '14px' } }), card('Security health', healthBody, { actions: [h('span', { class: 'muted' }, `${ov.failed24} failed sign-in(s) in the last 24 h`)] }));

  // ----- policy -----
  const profile = h('select', { class: 'inp' }, h('option', { value: 'standard', selected: p.profile === 'standard' }, 'Standard - demo friendly'), h('option', { value: 'strict', selected: p.profile === 'strict' }, 'Strict - recommended for real use'));
  const roleBoxes = ov.roles.map((r) => { const cb = h('input', { type: 'checkbox', checked: p.mfaRoles.includes(r), 'data-role': r }); return h('label', { class: 'row gap-s', style: { cursor: 'pointer' } }, cb, ROLE_LABEL[r] || r); });
  const demoCb = h('input', { type: 'checkbox', checked: p.showDemo });
  root.append(h('div', { style: { height: '14px' } }), card('Policy', h('div', { class: 'col' },
    h('div', { class: 'row wrap' }, h('div', { class: 'grow' }, h('label', { class: 'lb' }, 'Security profile'), profile)),
    h('div', { class: 'muted', style: { fontSize: '12.5px' } }, `Standard: ${8} character passwords, 4-hour idle timeout, lockout after 5 failures for 5 minutes. Strict: 12 characters with mixed classes, 30-minute idle timeout, 30-minute lockouts, two-factor for administrators, managers and finance, no demo hints, new or reset passwords must be changed at first sign-in.`),
    h('div', {}, h('label', { class: 'lb' }, 'Two-factor required for roles'), h('div', { class: 'row wrap', style: { gap: '16px' } }, roleBoxes)),
    h('label', { class: 'row gap-s', style: { cursor: 'pointer' } }, demoCb, 'Show the demo sign-in hint on the login page'),
    h('div', { class: 'row' }, btn('Save policy', 'check', async () => {
      try {
        const roles = roleBoxes.map((l) => l.querySelector('input')).filter((i) => i.checked).map((i) => i.dataset.role);
        if (roles.length && !roles.includes('admin') && !(await confirmBox('Administrators without two-factor', 'You are not requiring two-factor for administrators. Continue?', { okLabel: 'Continue' }))) return;
        await put('/api/security/policy', { profile: profile.value, mfa_required_roles: roles, show_demo_login: demoCb.checked });
        toast('Security policy saved'); reroute();
      } catch (e) { fail(e); }
    }, 'primary')))));

  // ----- users -----
  const g = grid({ rows: ov.users, exportName: 'security-users', pageSize: 25,
    columns: [{ key: 'username', label: 'User', render: (r) => h('b', {}, r.username) }, { key: 'full_name', label: 'Name' }, { key: 'role', label: 'Role', value: (r) => ROLE_LABEL[r.role] || r.role },
      { key: 'active', label: 'Active', type: 'bool' }, { key: 'mfa', label: 'Two-factor', render: (r) => h('span', { class: 'chip ' + (r.mfa ? 'green' : 'gray') }, r.mfa ? 'On' : 'Off'), value: (r) => (r.mfa ? 'On' : 'Off') },
      { key: 'demo_password', label: 'Demo password', render: (r) => (r.demo_password ? h('span', { class: 'chip red' }, 'Still default') : h('span', { class: 'chip green' }, 'Changed')), value: (r) => (r.demo_password ? 'default' : 'changed') },
      { key: 'locked', label: 'Locked', render: (r) => (r.locked ? h('span', { class: 'chip red' }, 'Locked') : ''), value: (r) => (r.locked ? 'locked' : '') },
      { key: 'last_login', label: 'Last sign-in', render: (r) => fdt(r.last_login) },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => h('span', { class: 'row gap-s' },
        r.mfa ? btn('Reset 2FA', 'undo', () => act(r, 'mfa-reset', `Reset two-factor for ${r.username}? They must enrol again and are signed out.`), 'sm') : null,
        btn('New password', 'key', () => act(r, 'force-password', `Make ${r.username} choose a new password at next sign-in?`), 'sm'),
        r.locked ? btn('Unlock', 'lock', () => act(r, 'unlock'), 'sm') : null, btn('Sign out', 'logout', () => act(r, 'sign-out', `Sign ${r.username} out of every device?`), 'sm')) }] });
  root.append(h('div', { style: { height: '14px' } }), card('Users and their protection', g.el, { flush: true }));
  // ----- events -----
  const ge = grid({ rows: ov.events.map((e, i) => ({ ...e, i })), rowId: (r) => r.i, pageSize: 15, exportName: 'security-events',
    columns: [{ key: 'ts', label: 'When' }, { key: 'username', label: 'User' }, { key: 'action', label: 'Event', render: (r) => h('span', { class: 'chip ' + (/failed|locked/.test(r.action) ? 'red' : /mfa-enabled|unlocked/.test(r.action) ? 'green' : 'blue') }, r.action) , value: (r) => r.action }, { key: 'ip', label: 'Address' }, { key: 'detail', label: 'Detail' }] });
  root.append(h('div', { style: { height: '14px' } }), card('Recent security events', ge.el, { flush: true }));

  async function act(u, what, msg) { try { if (msg && !(await confirmBox('Confirm', msg, { okLabel: 'Yes' }))) return; await post(`/api/security/users/${u.id}/${what}`); toast('Done'); reroute(); } catch (e) { fail(e); } }
  function disableMfa() {
    const pw = h('input', { class: 'inp', type: 'password', style: { width: '100%' } }), code = h('input', { class: 'inp', inputmode: 'numeric', style: { width: '100%' } });
    modal({ title: 'Turn off two-factor', size: 'wide', body: h('div', { class: 'col' }, h('label', { class: 'lb' }, 'Password'), pw, h('label', { class: 'lb' }, 'Current code from your app'), code),
      buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Turn off', cls: 'danger', onClick: async () => { await post('/api/me/mfa/disable', { password: pw.value, code: code.value }); toast('Two-factor turned off'); reroute(); } }] });
  }
}
