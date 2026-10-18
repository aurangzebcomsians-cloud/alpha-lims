// security hardening: MFA, login lockouts, session metadata, forced password change
module.exports = ({ db, addCol }) => {
  db.exec(`
CREATE TABLE IF NOT EXISTS user_mfa(user_id INTEGER PRIMARY KEY, secret_enc TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, recovery TEXT, last_step INTEGER NOT NULL DEFAULT 0, enrolled_at TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS login_locks(key TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0, first_at TEXT, locked_until TEXT);
`);
  addCol('users', 'must_change_password', 'INTEGER NOT NULL DEFAULT 0');
  addCol('users', 'pw_changed_at', 'TEXT');
  addCol('sessions', 'last_seen', 'TEXT');
  addCol('sessions', 'ip', 'TEXT');
  addCol('sessions', 'ua', 'TEXT');
};
