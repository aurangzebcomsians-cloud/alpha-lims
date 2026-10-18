// Security hardening checks (lockout, MFA, policy, headers). Run against a throwaway instance:
//   T=$(mktemp -d); ALPHA_DATA=$T node server/seed.js; ALPHA_DATA=$T PORT=4399 node server/index.js &   BASE=http://localhost:4399 node test/e2e-sec.js
const crypto = require('crypto');
const BASE = process.env.BASE || 'http://localhost:4399';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const jar = () => ({ cookie: '' });
const call = async (j, m, u, b) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha', cookie: j.cookie }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) j.cookie = sc.split(';')[0]; let d = null; try { d = await r.json(); } catch (_) {} return { s: r.status, d, h: r.headers }; };
const login = async (u, p = 'Alpha@2026') => { const j = jar(); const r = await call(j, 'POST', '/api/login', { username: u, password: p }); return { j, r }; };
// TOTP (RFC 6238) for the test client
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const dec32 = (s) => { let bits = 0, v = 0; const out = []; for (const c of s.replace(/\s/g, '')) { v = (v << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); };
const totp = (secret, step = Math.floor(Date.now() / 30e3)) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac('sha1', dec32(secret)).update(b).digest(); const o = h[19] & 15; return String(((h[o] & 127) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1e6).padStart(6, '0'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // ---- headers
  const root = await fetch(BASE + '/');
  const csp = root.headers.get('content-security-policy') || '';
  ok(/default-src 'self'/.test(csp) && /script-src 'self'(;|$)/.test(csp.replace(/ 'unsafe-inline'/, '')) && !/script-src[^;]*unsafe-inline/.test(csp), 'strict CSP on the app shell (no inline scripts)');
  ok(root.headers.get('x-content-type-options') === 'nosniff' && root.headers.get('x-frame-options') === 'SAMEORIGIN', 'nosniff + frame options');
  ok((await fetch(BASE + '/api/health')).headers.get('cache-control') === 'no-store', 'API responses are not cached');
  const pub = await (await fetch(BASE + '/api/public-config')).json();
  ok(pub.demo_hint === true, 'public config reachable without a session');

  // ---- login protection
  const bad = await call(jar(), 'POST', '/api/login', { username: 'nobody.here', password: 'x' });
  const bad2 = await call(jar(), 'POST', '/api/login', { username: 'viewer.demo', password: 'x' });
  ok(bad.s === 401 && bad2.s === 401 && bad.d.error === bad2.d.error, 'unknown user and wrong password give the same message');
  let last;
  for (let i = 0; i < 6; i++) last = await call(jar(), 'POST', '/api/login', { username: 'viewer.demo', password: 'wrong' + i });
  ok(last.s === 429, 'account locks after repeated failures');
  ok((await login('viewer.demo')).r.s === 429, 'correct password is refused while locked');
  const admin = (await login('demo')).j;
  const users = (await call(admin, 'GET', '/api/security/overview')).d.users;
  const viewer = users.find((u) => u.username === 'viewer.demo');
  ok(viewer && viewer.locked, 'security centre shows the account as locked');
  ok((await call(admin, 'POST', `/api/security/users/${viewer.id}/unlock`)).s === 200, 'administrator can unlock');
  ok((await login('viewer.demo')).r.s === 200, 'sign-in works again after unlock');
  const nonAdmin = (await login('engineer.demo')).j;
  ok((await call(nonAdmin, 'GET', '/api/security/overview')).s === 403, 'security overview is administrators only');

  // ---- sessions
  const s1 = (await login('manager.demo')).j; const s2 = (await login('manager.demo')).j;
  ok(s1.cookie !== s2.cookie && (await call(s1, 'GET', '/api/me')).s === 200, 'each sign-in gets its own session token');
  ok((await call(admin, 'POST', `/api/security/users/${users.find((u) => u.username === 'manager.demo').id}/sign-out`)).s === 200 && (await call(s1, 'GET', '/api/me')).s === 401, 'administrator can sign a user out everywhere');

  // ---- password policy
  const sec0 = (await call(admin, 'GET', '/api/me/security')).d;
  ok(sec0.profile === 'standard' && sec0.min_length === 8, 'standard profile by default');
  ok((await call(admin, 'POST', '/api/users', { username: 'sec.test1', full_name: 'Sec Test', role: 'viewer', password: 'short' })).s === 400, 'short passwords are refused');
  const mk = await call(admin, 'POST', '/api/users', { username: 'sec.test1', full_name: 'Sec Test', role: 'engineer', password: 'Longer-Password-1' });
  ok(mk.s === 200, 'a compliant password is accepted');
  const t1 = (await login('sec.test1', 'Longer-Password-1')).j;
  ok((await call(t1, 'POST', '/api/me/password', { current: 'Longer-Password-1', password: 'Longer-Password-1' })).s === 400, 'new password must differ from the old one');
  ok((await call(t1, 'POST', '/api/me/password', { current: 'wrong', password: 'Another-Password-2' })).s === 400, 'current password is checked');
  ok((await call(t1, 'POST', '/api/me/password', { current: 'Longer-Password-1', password: 'Another-Password-2' })).s === 200, 'password can be changed');

  // ---- two-factor
  const u = (await login('engineer.demo')).j;
  const setup = await call(u, 'POST', '/api/me/mfa/setup');
  ok(setup.s === 200 && /^otpauth:\/\/totp\//.test(setup.d.uri) && setup.d.qr.includes('<svg'), 'MFA set-up returns a QR code and key');
  const secret = setup.d.secret;
  ok((await call(u, 'POST', '/api/me/mfa/enable', { code: '000000' })).s === 400, 'wrong code does not enable MFA');
  const en = await call(u, 'POST', '/api/me/mfa/enable', { code: totp(secret) });
  ok(en.s === 200 && en.d.recovery_codes.length === 8, 'MFA enabled with 8 recovery codes');
  const first = await login('engineer.demo');
  ok(first.r.d.mfa_required === true && !first.j.cookie, 'password alone no longer signs in');
  ok((await call(jar(), 'POST', '/api/login/mfa', { ticket: first.r.d.ticket, code: '123456' })).s === 401, 'wrong code is rejected');
  ok((await call(jar(), 'POST', '/api/login/mfa', { ticket: 'forged.ticket', code: totp(secret) })).s === 401, 'forged ticket is rejected');
  // the enrol code used the current step: wait for the next step so a fresh code is valid (replay of a used step is refused)
  await sleep(31000);
  const j2 = jar(); const ok2 = await call(j2, 'POST', '/api/login/mfa', { ticket: first.r.d.ticket, code: totp(secret) });
  ok(ok2.s === 200 && (await call(j2, 'GET', '/api/me')).s === 200, 'correct code signs in');
  const again = await login('engineer.demo');
  ok((await call(jar(), 'POST', '/api/login/mfa', { ticket: again.r.d.ticket, code: totp(secret) })).s === 401, 'a code cannot be used twice (replay protection)');
  const rc = en.d.recovery_codes[0];
  const third = await login('engineer.demo');
  const j3 = jar(); const rr = await call(j3, 'POST', '/api/login/mfa', { ticket: third.r.d.ticket, code: rc });
  ok(rr.s === 200 && rr.d.recovery_left === 7, 'a recovery code signs in once');
  const fourth = await login('engineer.demo');
  ok((await call(jar(), 'POST', '/api/login/mfa', { ticket: fourth.r.d.ticket, code: rc })).s === 401, 'a recovery code cannot be reused');
  ok((await call(admin, 'POST', `/api/security/users/${users.find((x) => x.username === 'engineer.demo').id}/mfa-reset`)).s === 200 && (await login('engineer.demo')).r.d.ok === true, 'administrator can reset a user\'s MFA');

  // ---- role-based enforcement + forced password change
  ok((await call(admin, 'PUT', '/api/security/policy', { mfa_required_roles: ['finance'] })).s === 200, 'administrator can require MFA for a role');
  const fin = (await login('finance.demo')).j;
  const blocked = await call(fin, 'GET', '/api/customers');
  ok(blocked.s === 403 && blocked.d.code === 'MFA_SETUP_REQUIRED', 'required role is blocked until MFA is set up');
  ok((await call(fin, 'GET', '/api/me')).s === 200 && (await call(fin, 'POST', '/api/me/mfa/setup')).s === 200, 'but can reach the set-up endpoints');
  await call(admin, 'PUT', '/api/security/policy', { mfa_required_roles: null });
  ok((await call(fin, 'GET', '/api/customers')).s === 200, 'enforcement lifts when the policy is removed');
  const chk = users.find((x) => x.username === 'checker.demo');
  await call(admin, 'POST', `/api/security/users/${chk.id}/force-password`);
  const cj = (await login('checker.demo')).j;
  const fb = await call(cj, 'GET', '/api/customers');
  ok(fb.s === 403 && fb.d.code === 'PASSWORD_CHANGE_REQUIRED', 'forced password change blocks the app');
  ok((await call(cj, 'POST', '/api/me/password', { current: 'Alpha@2026', password: 'Fresh-Checker-Pass-9' })).s === 200 && (await call(cj, 'GET', '/api/customers')).s === 200, 'changing the password lifts the block');

  await call(cj, 'POST', '/api/me/password', { current: 'Fresh-Checker-Pass-9', password: 'Alpha@2026' }); // restore the demo password

  // ---- strict profile (admin enrols MFA first, as the gate requires)
  const sj = (await login('demo')).j; const ssec = await call(sj, 'POST', '/api/me/mfa/setup');
  await call(sj, 'POST', '/api/me/mfa/enable', { code: totp(ssec.d.secret) });
  ok((await call(sj, 'PUT', '/api/security/policy', { profile: 'strict' })).s === 200, 'strict profile can be applied');
  ok((await (await fetch(BASE + '/api/public-config')).json()).demo_hint === false, 'strict profile hides the demo hint');
  const mk2 = await call(sj, 'POST', '/api/users', { username: 'sec.test2', full_name: 'Strict Test', role: 'viewer', password: 'Abcdefgh1!' });
  ok(mk2.s === 400, 'strict: 10 characters is too short');
  ok((await call(sj, 'POST', '/api/users', { username: 'sec.test2', full_name: 'Strict Test', role: 'viewer', password: 'alllowercaseletters' })).s === 400, 'strict: must mix character classes');
  const mk3 = await call(sj, 'POST', '/api/users', { username: 'sec.test2', full_name: 'Strict Test', role: 'viewer', password: 'Long-Strict-Pass-2026!' });
  ok(mk3.s === 200, 'strict: a strong password is accepted');
  const ov = (await call(sj, 'GET', '/api/security/overview')).d;
  ok(ov.users.find((x) => x.username === 'sec.test2') && (await login('sec.test2', 'Long-Strict-Pass-2026!')).j.cookie, 'strict: admin-created user can sign in');
  const gj = (await login('sec.test2', 'Long-Strict-Pass-2026!')).j;
  ok((await call(gj, 'GET', '/api/customers')).d.code === 'PASSWORD_CHANGE_REQUIRED', 'strict: admin-set passwords must be changed at first sign-in');
  // restore so the instance is usable for other suites
  await sleep(31000);
  const lj = await login('demo'); const lj2 = jar();
  await call(lj2, 'POST', '/api/login/mfa', { ticket: lj.r.d.ticket, code: totp(ssec.d.secret) });
  ok((await call(lj2, 'PUT', '/api/security/policy', { profile: 'standard', mfa_required_roles: null, show_demo_login: true })).s === 200, 'policy can be returned to standard');
  const demoId = ov.users.find((x) => x.username === 'demo').id;
  await call(lj2, 'POST', `/api/security/users/${demoId}/mfa-reset`); // leave the instance as we found it
  ok((await login('demo')).r.d.ok === true, 'demo can sign in with a password alone again after cleanup');
  console.log(`\nE2E security result: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
