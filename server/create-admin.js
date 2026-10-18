'use strict';
// Creates (or resets) the first administrator on a new installation.
//   ALPHA_ADMIN_USER=admin ALPHA_ADMIN_PASSWORD='long-unique-passphrase' node server/create-admin.js
const { q } = require('./db');
const A = require('./auth');
const SEC = require('./security');
const user = process.env.ALPHA_ADMIN_USER || 'admin', pw = process.env.ALPHA_ADMIN_PASSWORD;
if (!pw) { console.error('Set ALPHA_ADMIN_PASSWORD (at least 12 characters, mixed).'); process.exit(2); }
if (!/^[A-Za-z0-9._-]{3,40}$/.test(user)) { console.error('ALPHA_ADMIN_USER must be 3-40 letters, digits, dot, dash or underscore.'); process.exit(2); }
try { SEC.checkPassword(pw, user); if (pw.length < 12) throw new Error('Use at least 12 characters for the administrator'); } catch (e) { console.error(e.message); process.exit(2); }
const ex = q.get('SELECT id FROM users WHERE username=? COLLATE NOCASE', user);
if (ex) { q.run("UPDATE users SET pass_hash=?, role='admin', active=1, must_change_password=0, pw_changed_at=? WHERE id=?", A.hashPassword(pw), new Date().toISOString(), ex.id); console.log(`Administrator '${user}' updated.`); }
else { q.run("INSERT INTO users(username,pass_hash,full_name,role,email,active) VALUES(?,?,?,?,?,1)", user, A.hashPassword(pw), 'Administrator', 'admin', null); console.log(`Administrator '${user}' created.`); }
if (process.env.ALPHA_STRICT !== '0') { require('./db').setSetting('security_profile', 'strict'); require('./db').setSetting('show_demo_login', '0'); console.log('Strict security profile enabled. Sign in and set up two-factor authentication when prompted.'); }
