'use strict';
// Security layer: login protection (lockout, rate limits), TOTP two-factor, password policy, security headers,
// forced password change, MFA enforcement by role, and the Security centre API.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { q, audit, getSetting, setSetting, DATA_DIR } = require('./db');
const A = require('./auth');
const { HttpError } = A;

const ip = (req) => req.ip || req.socket.remoteAddress || '';
const nowIso = () => new Date().toISOString();

// ---------------- secret key (encrypts MFA secrets; signs MFA tickets) ----------------
const KEY = (() => {
  if (process.env.ALPHA_SECRET_KEY) return crypto.createHash('sha256').update(process.env.ALPHA_SECRET_KEY).digest();
  const f = path.join(DATA_DIR, 'secret.key');
  try { return Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'hex'); } catch (_) {}
  const k = crypto.randomBytes(32); fs.writeFileSync(f, k.toString('hex'), { mode: 0o600 }); return k;
})();
const keyFromEnv = !!process.env.ALPHA_SECRET_KEY;
const enc = (txt) => { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', KEY, iv); const ct = Buffer.concat([c.update(String(txt), 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64'); };
const dec = (b64) => { const b = Buffer.from(b64, 'base64'); const d = crypto.createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); };
const sign = (obj) => { const p = Buffer.from(JSON.stringify(obj)).toString('base64url'); return p + '.' + crypto.createHmac('sha256', KEY).update(p).digest('base64url'); };
const unsign = (t) => { const [p, m] = String(t || '').split('.'); if (!p || !m) return null; const e = crypto.createHmac('sha256', KEY).update(p).digest('base64url'); if (e.length !== m.length || !crypto.timingSafeEqual(Buffer.from(e), Buffer.from(m))) return null; try { const o = JSON.parse(Buffer.from(p, 'base64url').toString()); return o.exp > Date.now() ? o : null; } catch (_) { return null; } };

// ---------------- policy ----------------
const MFA_ROLES_STRICT = ['admin', 'manager', 'finance'];
function policy() {
  const strict = getSetting('security_profile', 'standard') === 'strict';
  const custom = getSetting('mfa_required_roles', null);
  return {
    profile: strict ? 'strict' : 'standard',
    minLength: strict ? 12 : 8, classes: strict ? 3 : 0,
    idleMinutes: strict ? 30 : 240,
    lockThreshold: 5, lockMinutes: strict ? 30 : 5,
    mfaRoles: custom != null ? String(custom).split(',').map((x) => x.trim()).filter(Boolean) : (strict ? MFA_ROLES_STRICT : []),
    showDemo: getSetting('show_demo_login', strict ? '0' : '1') !== '0',
  };
}
A.setIdleMinutes(() => policy().idleMinutes);
const COMMON = new Set(['password', 'password1', 'qwerty123', '12345678', '123456789', '1234567890', 'admin123', 'letmein', 'welcome1', 'alpha@2026', 'alpha2026', 'iloveyou']);
function checkPassword(pw, username) {
  const p = policy(); pw = String(pw || '');
  if (pw.length < p.minLength) throw new HttpError(400, `Password must be at least ${p.minLength} characters`);
  if (pw.length > 200) throw new HttpError(400, 'Password is too long');
  if (p.classes) { const n = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length; if (n < p.classes) throw new HttpError(400, `Password must mix at least ${p.classes} of: lower case, upper case, digits, symbols`); }
  if (p.profile === 'strict') {
    if (COMMON.has(pw.toLowerCase())) throw new HttpError(400, 'That password is too common');
    if (username && pw.toLowerCase().includes(String(username).toLowerCase()) && String(username).length >= 3) throw new HttpError(400, 'Password must not contain the user name');
  }
}

// ---------------- login lockout + rate limits ----------------
const ipHits = new Map();
function ipLimit(req, key, max, windowMs, msg) {
  const k = key + ':' + ip(req); const now = Date.now();
  const a = (ipHits.get(k) || []).filter((t) => now - t < windowMs); a.push(now); ipHits.set(k, a);
  if (a.length > max) throw new HttpError(429, msg || 'Too many requests. Please slow down.');
  if (ipHits.size > 20000) for (const [kk, v] of ipHits) if (!v.length || now - v[v.length - 1] > windowMs) ipHits.delete(kk);
}
const ipFails = (req, key, windowMs) => { const now = Date.now(); const a = (ipHits.get(key + ':' + ip(req)) || []).filter((t) => now - t < windowMs); return a.length; };
const ipFail = (req, key) => { const k = key + ':' + ip(req); const a = ipHits.get(k) || []; a.push(Date.now()); ipHits.set(k, a); };
const lockKey = (u) => 'u:' + String(u || '').toLowerCase().slice(0, 64);
function checkLocked(name) {
  const r = q.get('SELECT * FROM login_locks WHERE key=?', lockKey(name));
  if (r && r.locked_until && r.locked_until > nowIso()) { const m = Math.max(1, Math.ceil((Date.parse(r.locked_until) - Date.now()) / 60e3)); throw new HttpError(429, `Too many failed attempts. Try again in ${m} minute${m > 1 ? 's' : ''}.`); }
}
function recordFailure(name, req, why) {
  const p = policy(); const k = lockKey(name); const r = q.get('SELECT * FROM login_locks WHERE key=?', k);
  const fresh = !r || !r.first_at || Date.now() - Date.parse(r.first_at) > 30 * 60e3;
  const count = fresh ? 1 : r.count + 1;
  const locked = count >= p.lockThreshold ? new Date(Date.now() + p.lockMinutes * 60e3).toISOString() : null;
  q.run('INSERT INTO login_locks(key,count,first_at,locked_until) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET count=excluded.count, first_at=excluded.first_at, locked_until=excluded.locked_until', k, locked ? 0 : count, fresh ? nowIso() : r.first_at, locked);
  audit({ username: String(name || '?').slice(0, 40) }, locked ? 'login-locked' : 'login-failed', 'user', '', why || '', ip(req));
}
const clearFailures = (name) => q.run('DELETE FROM login_locks WHERE key=?', lockKey(name));
const DUMMY = A.hashPassword('dummy-password-for-timing');

// ---------------- TOTP (RFC 6238) ----------------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32enc = (buf) => { let bits = 0, v = 0, out = ''; for (const b of buf) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += B32[(v << (5 - bits)) & 31]; return out; };
const b32dec = (s) => { let bits = 0, v = 0; const out = []; for (const c of String(s).replace(/=+$/, '').toUpperCase()) { const i = B32.indexOf(c); if (i < 0) continue; v = (v << 5) | i; bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); };
const hotp = (secret, counter) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(counter)); const h = crypto.createHmac('sha1', secret).update(b).digest(); const o = h[19] & 15; return String(((h[o] & 127) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1e6).padStart(6, '0'); };
function verifyTotp(secret, code, lastStep) {
  code = String(code || '').replace(/\s/g, ''); if (!/^\d{6}$/.test(code)) return null;
  const step = Math.floor(Date.now() / 30e3);
  for (const d of [0, -1, 1]) { const s = step + d; if (s <= lastStep) continue; const e = hotp(secret, s); if (e.length === code.length && crypto.timingSafeEqual(Buffer.from(e), Buffer.from(code))) return s; }
  return null;
}
const mfaRow = (uid) => q.get('SELECT * FROM user_mfa WHERE user_id=?', uid);
const mfaEnabled = (uid) => { const r = mfaRow(uid); return !!(r && r.enabled); };
const sha = A.sha;
const newRecoveryCodes = () => { const codes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex').replace(/(.{5})(.{5})/, '$1-$2')); return { codes, hashes: codes.map((c) => sha(c.replace('-', ''))) }; };
function checkSecondFactor(uid, code) {
  const r = mfaRow(uid); if (!r || !r.enabled) return false;
  const clean = String(code || '').trim();
  const step = verifyTotp(b32dec(dec(r.secret_enc)), clean, r.last_step);
  if (step) { q.run('UPDATE user_mfa SET last_step=?, updated_at=? WHERE user_id=?', step, nowIso(), uid); return 'totp'; }
  const h = sha(clean.replace(/[-\s]/g, '').toLowerCase()); const list = JSON.parse(r.recovery || '[]');
  if (list.includes(h)) { q.run('UPDATE user_mfa SET recovery=?, updated_at=? WHERE user_id=?', JSON.stringify(list.filter((x) => x !== h)), nowIso(), uid); return 'recovery'; }
  return false;
}

// ---------------- sessions ----------------
const setCookie = (req, res, s) => res.setHeader('Set-Cookie', `alpha_sid=${s.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${s.maxAge}${req.secure ? '; Secure' : ''}`);
function startSession(req, res, u) {
  const old = A.parseCookies(req).alpha_sid; if (old) A.destroySession(old); // rotate: never reuse a pre-login token
  const s = A.createSession(u.id, { ip: ip(req), ua: req.headers['user-agent'] });
  setCookie(req, res, s);
  q.run("UPDATE users SET last_login=datetime('now') WHERE id=?", u.id);
  audit(u, 'login', 'user', u.id, '', ip(req));
}

// ---------------- headers ----------------
const CSP_APP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self' blob:; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
const CSP_DOC = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; frame-ancestors 'self'; object-src 'none'; base-uri 'self'";
function headers(req, res, next) {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'same-origin', 'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(self), payment=(), usb=()', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin' });
  res.set('Content-Security-Policy', /^\/(print|verify)\b/.test(req.path) ? CSP_DOC : CSP_APP);
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (req.path.startsWith('/api') || /^\/(print|files|verify)\b/.test(req.path)) res.set('Cache-Control', 'no-store');
  next();
}

// ---------------- gate (MFA enrolment / forced password change) ----------------
const GATE_OK = /^\/api\/(me|logout|public-config)(\/|$)/;
function gate(req) {
  const u = req.user; const pth = req.originalUrl.split('?')[0];
  if (GATE_OK.test(pth) || !pth.startsWith('/api')) return null;
  if (u.must_change_password) return { status: 403, code: 'PASSWORD_CHANGE_REQUIRED', error: 'You must change your password before continuing.' };
  if (policy().mfaRoles.includes(u.role) && !mfaEnabled(u.id)) return { status: 403, code: 'MFA_SETUP_REQUIRED', error: 'Two-factor authentication must be set up before continuing.' };
  return null;
}

// ---------------- public routes (no session) ----------------
function mountPublic(app, { wrap }) {
  app.get('/api/public-config', wrap(() => ({ demo_hint: policy().showDemo, name: 'Alpha' })));
  app.post('/api/login', wrap((req, res) => {
    if (ipFails(req, 'login', 10 * 60e3) >= 30) throw new HttpError(429, 'Too many failed sign-in attempts from this address. Please wait a few minutes.');
    const { username, password } = req.body || {};
    const name = String(username || '').slice(0, 64);
    checkLocked(name);
    const u = q.get('SELECT * FROM users WHERE username=? COLLATE NOCASE', name);
    const ok = A.verifyPassword(String(password || ''), u ? u.pass_hash : DUMMY) && u && u.active;
    if (!ok) { ipFail(req, 'login'); recordFailure(name, req); throw new HttpError(401, 'Login denied: wrong user name or password'); }
    if (mfaEnabled(u.id)) return { mfa_required: true, ticket: sign({ u: u.id, exp: Date.now() + 5 * 60e3, n: crypto.randomBytes(6).toString('hex') }) };
    clearFailures(name); startSession(req, res, u);
    return { ok: true };
  }));
  app.post('/api/login/mfa', wrap((req, res) => {
    if (ipFails(req, 'mfa', 10 * 60e3) >= 30) throw new HttpError(429, 'Too many attempts. Please wait a few minutes.');
    const t = unsign((req.body || {}).ticket);
    if (!t) throw new HttpError(401, 'Your sign-in expired. Please start again.');
    const u = q.get('SELECT * FROM users WHERE id=?', t.u);
    if (!u || !u.active) throw new HttpError(401, 'Login denied');
    checkLocked(u.username);
    const how = checkSecondFactor(u.id, (req.body || {}).code);
    if (!how) { ipFail(req, 'mfa'); recordFailure(u.username, req, 'mfa'); throw new HttpError(401, 'That code is not valid. Check the code in your authenticator app and try again.'); }
    clearFailures(u.username); startSession(req, res, u);
    if (how === 'recovery') audit(u, 'mfa-recovery-used', 'user', u.id, '', ip(req));
    return { ok: true, recovery_left: JSON.parse(mfaRow(u.id).recovery || '[]').length };
  }));
  app.post('/api/logout', wrap((req, res) => {
    const t = A.parseCookies(req).alpha_sid; if (t) A.destroySession(t);
    res.setHeader('Set-Cookie', 'alpha_sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    return { ok: true };
  }));
}

// ---------------- authenticated routes ----------------
function mount(app, { wrap, int }) {
  const admin = (req) => { if (!A.can(req.user, '*') && !A.can(req.user, 'config')) throw new HttpError(403, 'Only administrators can do this'); };
  app.get('/api/me/security', wrap((req) => { const p = policy(); return { mfa_enabled: mfaEnabled(req.user.id), mfa_required: p.mfaRoles.includes(req.user.role), must_change_password: !!req.user.must_change_password, profile: p.profile, min_length: p.minLength, recovery_left: mfaRow(req.user.id) ? JSON.parse(mfaRow(req.user.id).recovery || '[]').length : 0 }; }));
  app.post('/api/me/mfa/setup', wrap((req) => {
    if (mfaEnabled(req.user.id)) throw new HttpError(400, 'Two-factor authentication is already on. Turn it off first to enrol a new device.');
    const secret = crypto.randomBytes(20);
    q.run('INSERT INTO user_mfa(user_id,secret_enc,enabled,recovery,last_step) VALUES(?,?,0,?,0) ON CONFLICT(user_id) DO UPDATE SET secret_enc=excluded.secret_enc, enabled=0, recovery=excluded.recovery, last_step=0', req.user.id, enc(b32enc(secret)), '[]');
    const uri = `otpauth://totp/Alpha:${encodeURIComponent(req.user.username)}?secret=${b32enc(secret)}&issuer=Alpha&algorithm=SHA1&digits=6&period=30`;
    return { secret: b32enc(secret).replace(/(.{4})/g, '$1 ').trim(), uri, qr: require('./print').qrSvg(uri, 190) };
  }));
  app.post('/api/me/mfa/enable', wrap((req) => {
    ipLimit(req, 'mfa-enable', 20, 10 * 60e3);
    const r = mfaRow(req.user.id); if (!r) throw new HttpError(400, 'Start the set-up first');
    const step = verifyTotp(b32dec(dec(r.secret_enc)), (req.body || {}).code, 0);
    if (!step) throw new HttpError(400, 'That code is not valid. Make sure your phone clock is correct and try the next code.');
    const rec = newRecoveryCodes();
    q.run('UPDATE user_mfa SET enabled=1, recovery=?, last_step=?, enrolled_at=?, updated_at=? WHERE user_id=?', JSON.stringify(rec.hashes), step, nowIso(), nowIso(), req.user.id);
    audit(req.user, 'mfa-enabled', 'user', req.user.id, '', ip(req));
    return { ok: true, recovery_codes: rec.codes };
  }));
  app.post('/api/me/mfa/disable', wrap((req) => {
    if (policy().mfaRoles.includes(req.user.role)) throw new HttpError(403, 'Two-factor authentication is required for your role and cannot be turned off.');
    const u = q.get('SELECT * FROM users WHERE id=?', req.user.id);
    if (!A.verifyPassword(String((req.body || {}).password || ''), u.pass_hash)) throw new HttpError(400, 'Password is wrong');
    if (!checkSecondFactor(u.id, (req.body || {}).code)) throw new HttpError(400, 'That code is not valid');
    q.run('DELETE FROM user_mfa WHERE user_id=?', u.id); audit(req.user, 'mfa-disabled', 'user', u.id, '', ip(req));
    return { ok: true };
  }));
  app.post('/api/me/password', wrap((req) => {
    const { current, password } = req.body || {};
    const u = q.get('SELECT * FROM users WHERE id=?', req.user.id);
    if (!A.verifyPassword(String(current || ''), u.pass_hash)) throw new HttpError(400, 'Current password is wrong');
    checkPassword(password, u.username);
    if (String(password) === String(current)) throw new HttpError(400, 'Choose a new password that is different from the current one');
    q.run("UPDATE users SET pass_hash=?, must_change_password=0, pw_changed_at=? WHERE id=?", A.hashPassword(password), nowIso(), u.id);
    A.destroyUserSessions(u.id, A.parseCookies(req).alpha_sid); // sign out every other device
    audit(req.user, 'password-change', 'user', u.id, '', ip(req));
    return { ok: true };
  }));

  // ----- Security centre (administrators) -----
  const demoPw = (u) => { try { return A.verifyPassword('Alpha@2026', u.pass_hash); } catch (_) { return false; } };
  app.get('/api/security/overview', wrap((req) => {
    admin(req); const p = policy();
    const users = q.all('SELECT id,username,full_name,role,active,last_login,must_change_password,pw_changed_at,pass_hash FROM users ORDER BY username').map(({ pass_hash, ...u }) => ({ ...u, mfa: mfaEnabled(u.id), demo_password: demoPw({ pass_hash }), locked: !!q.get("SELECT 1 FROM login_locks WHERE key=? AND locked_until > ?", lockKey(u.username), nowIso()) }));
    const day = new Date(Date.now() - 864e5).toISOString().slice(0, 19).replace('T', ' ');
    const events = q.all("SELECT ts, username, action, ip, detail FROM audit WHERE action IN ('login-failed','login-locked','mfa-enabled','mfa-disabled','mfa-reset','mfa-recovery-used','password-change','password-reset-forced','security-policy','account-unlocked','session-ended') ORDER BY id DESC LIMIT 60");
    const failed24 = q.get("SELECT COUNT(*) c FROM audit WHERE action IN ('login-failed','login-locked') AND ts >= ?", day).c;
    const bk = (() => { try { const dir = process.env.ALPHA_BACKUP_DIR || path.join(__dirname, '..', 'backups'); const f = fs.readdirSync(dir).filter((x) => /\.enc$/.test(x)).map((x) => fs.statSync(path.join(dir, x)).mtimeMs); return f.length ? Math.max(...f) : 0; } catch (_) { return 0; } })();
    const act = users.filter((u) => u.active); const priv = act.filter((u) => ['admin', 'manager', 'finance'].includes(u.role));
    const checks = [
      ['Strict security profile', p.profile === 'strict', 'Longer passwords, 30-minute idle timeout, two-factor for key roles, longer lockouts, demo hints hidden.'],
      ['HTTPS in use', !!req.secure, 'Serve Alpha only over HTTPS (behind a TLS proxy or tunnel).'],
      ['Two-factor on for administrators, managers and finance', priv.length > 0 && priv.every((u) => u.mfa), 'Turn on two-factor for every privileged account.'],
      ['No account uses the demo password', !act.some((u) => u.demo_password), 'Change the demo password on every account before real use.'],
      ['Secret key supplied by the environment', keyFromEnv, 'Set ALPHA_SECRET_KEY (see DEPLOYMENT.md) so MFA secrets are not tied to a key file on disk.'],
      ['Encrypted backup in the last 48 hours', bk > Date.now() - 48 * 3600e3, 'Schedule deploy/backup.js (encrypted, optionally copied to cloud storage).'],
      ['Running in production mode', process.env.NODE_ENV === 'production', 'Start with NODE_ENV=production.'],
    ].map(([name, pass, fix]) => ({ name, pass, fix }));
    return { policy: p, roles: Object.keys(A.ROLES), users, events, failed24, checks, score: Math.round(100 * checks.filter((c) => c.pass).length / checks.length) };
  }));
  app.put('/api/security/policy', wrap((req) => {
    admin(req); const b = req.body || {};
    if (b.profile) { if (!['standard', 'strict'].includes(b.profile)) throw new HttpError(400, 'Unknown profile'); setSetting('security_profile', b.profile); if (b.profile === 'strict') setSetting('show_demo_login', '0'); }
    if (b.mfa_required_roles !== undefined) { const roles = (Array.isArray(b.mfa_required_roles) ? b.mfa_required_roles : []).filter((r) => A.ROLES[r]); if (b.mfa_required_roles === null) q.run("DELETE FROM settings WHERE key='mfa_required_roles'"); else setSetting('mfa_required_roles', roles.join(',')); }
    if (b.show_demo_login !== undefined) setSetting('show_demo_login', b.show_demo_login ? '1' : '0');
    audit(req.user, 'security-policy', 'settings', '', JSON.stringify(b).slice(0, 200), ip(req));
    return { ok: true, policy: policy() };
  }));
  app.post('/api/security/users/:id/mfa-reset', wrap((req) => { admin(req); const id = int(req.params.id); q.run('DELETE FROM user_mfa WHERE user_id=?', id); A.destroyUserSessions(id); audit(req.user, 'mfa-reset', 'user', id, '', ip(req)); return { ok: true }; }));
  app.post('/api/security/users/:id/force-password', wrap((req) => { admin(req); const id = int(req.params.id); q.run('UPDATE users SET must_change_password=1 WHERE id=?', id); audit(req.user, 'password-reset-forced', 'user', id, '', ip(req)); return { ok: true }; }));
  app.post('/api/security/users/:id/unlock', wrap((req) => { admin(req); const id = int(req.params.id); const u = q.get('SELECT username FROM users WHERE id=?', id); if (u) clearFailures(u.username); audit(req.user, 'account-unlocked', 'user', id, '', ip(req)); return { ok: true }; }));
  app.post('/api/security/users/:id/sign-out', wrap((req) => { admin(req); const id = int(req.params.id); A.destroyUserSessions(id); audit(req.user, 'session-ended', 'user', id, 'all sessions', ip(req)); return { ok: true }; }));
}

// global API rate limit (per address): generous for normal use, stops scraping and brute-force floods
const apiLimit = (req, res, next) => { try { ipLimit(req, 'api', 4000, 60e3, 'Too many requests. Please slow down.'); next(); } catch (e) { res.status(429).set('Retry-After', '30').json({ error: e.message }); } };

module.exports = { headers, gate, mountPublic, mount, policy, checkPassword, apiLimit, mfaEnabled };
