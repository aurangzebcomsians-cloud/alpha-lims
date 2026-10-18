'use strict';
const crypto = require('crypto');
const { q } = require('./db');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const ROLES = {
  admin: { label: 'Administrator', caps: ['*'] },
  manager: { label: 'Department Manager', caps: ['write', 'write_invoice', 'config', 'delete', 'check_quote', 'approve_quote', 'check_report', 'approve_report', 'approve_confirmation', 'approve_delivery', 'record_payment'] },
  checker: { label: 'Technical Checker', caps: ['write', 'write_invoice', 'check_quote', 'check_report'] },
  engineer: { label: 'Engineer', caps: ['write', 'write_invoice'] },
  finance: { label: 'Finance', caps: ['write_invoice', 'approve_invoice', 'tax_invoice', 'record_payment'] },
  viewer: { label: 'Read-only', caps: [] },
};

const ALL_CAPS = [['write', 'Create and edit records'], ['write_invoice', 'Prepare bills of quantity'], ['config', 'Manage masters and configuration'], ['delete', 'Delete records'], ['check_quote', 'Check quotations'], ['approve_quote', 'Approve quotations'],
  ['approve_confirmation', 'Contract review (confirmations)'], ['check_report', 'Check reports and review lab results'], ['approve_report', 'Final report approval'], ['approve_delivery', 'Approve deliveries'], ['approve_invoice', 'Approve bills of quantity (finance)'], ['tax_invoice', 'Issue tax invoices'], ['record_payment', 'Record payments']];
let overrides = null;
const reloadCaps = () => { overrides = {}; for (const r of q.all('SELECT * FROM role_caps')) (overrides[r.role] ||= {})[r.cap] = r.allowed; };
const capsFor = (role) => {
  if (!ROLES[role]) return [];
  if (ROLES[role].caps.includes('*')) return ['*'];
  if (!overrides) reloadCaps();
  const set = new Set(ROLES[role].caps);
  for (const [cap, allowed] of Object.entries(overrides[role] || {})) allowed ? set.add(cap) : set.delete(cap);
  return [...set];
};
const can = (user, cap) => { if (!user) return false; const c = capsFor(user.role); return c.includes('*') || c.includes(cap); };
const need = (user, cap) => { if (!can(user, cap)) throw new HttpError(403, 'Your role does not have permission for this action'); };

const hashPassword = (pw, salt = crypto.randomBytes(16).toString('hex')) =>
  `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
const verifyPassword = (pw, stored) => {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const h = crypto.scryptSync(pw, salt, 64);
  const b = Buffer.from(hash, 'hex');
  return b.length === h.length && crypto.timingSafeEqual(h, b);
};

const SESSION_HOURS = 12;
const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
let idleMinutes = () => 240; // replaced by security.js (policy)
const setIdleMinutes = (fn) => { idleMinutes = fn; };
// the cookie holds a random token; only its SHA-256 is stored, so a leaked database cannot be replayed as sessions
const createSession = (userId, meta = {}) => {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + SESSION_HOURS * 3600e3).toISOString();
  q.run('INSERT INTO sessions(token,user_id,expires,last_seen,ip,ua) VALUES(?,?,?,?,?,?)', sha(token), userId, expires, now, String(meta.ip || '').slice(0, 64), String(meta.ua || '').slice(0, 200));
  q.run('DELETE FROM sessions WHERE expires < ?', now);
  return { token, maxAge: SESSION_HOURS * 3600 };
};
const sessionUser = (token) => {
  if (!token) return null;
  const h = sha(token);
  const s = q.get('SELECT rowid rid, * FROM sessions WHERE token=?', h);
  const now = Date.now();
  if (!s || s.expires < new Date(now).toISOString()) return null;
  const idle = idleMinutes() * 60e3;
  if (s.last_seen && now - Date.parse(s.last_seen) > idle) { q.run('DELETE FROM sessions WHERE token=?', h); return null; }
  if (!s.last_seen || now - Date.parse(s.last_seen) > 60e3) q.run('UPDATE sessions SET last_seen=? WHERE token=?', new Date(now).toISOString(), h);
  const u = q.get('SELECT id,username,full_name,role,email,employee_id,active,must_change_password FROM users WHERE id=?', s.user_id);
  return u && u.active ? u : null;
};
const destroySession = (token) => q.run('DELETE FROM sessions WHERE token=?', sha(token));
const destroyUserSessions = (userId, exceptToken) => q.run('DELETE FROM sessions WHERE user_id=? AND token<>?', userId, exceptToken ? sha(exceptToken) : '');

const parseCookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));

module.exports = { sha, setIdleMinutes, destroyUserSessions, HttpError, ROLES, ALL_CAPS, capsFor, reloadCaps, can, need, hashPassword, verifyPassword, createSession, sessionUser, destroySession, parseCookies };
