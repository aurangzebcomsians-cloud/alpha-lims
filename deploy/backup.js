#!/usr/bin/env node
'use strict';
// Encrypted backups (AES-256-GCM, key derived with scrypt) of the database and uploads, with retention and optional upload to
// Supabase Storage. No npm dependencies.
//   ALPHA_BACKUP_KEY=...  node deploy/backup.js create            -> backups/alpha-db-<ts>.bak.enc + alpha-uploads-<ts>.tgz.enc
//   ALPHA_BACKUP_KEY=...  node deploy/backup.js verify <file.enc>
//   ALPHA_BACKUP_KEY=...  node deploy/backup.js restore <file.enc> <output-file>
// Optional: ALPHA_BACKUP_DIR, ALPHA_BACKUP_KEEP (default 14 sets), SUPABASE_URL, SUPABASE_SERVICE_KEY, SUPABASE_BUCKET
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DATA = process.env.ALPHA_DATA || path.join(ROOT, 'data');
const OUT = process.env.ALPHA_BACKUP_DIR || path.join(ROOT, 'backups');
const KEEP = Number(process.env.ALPHA_BACKUP_KEEP || 14);
const MAGIC = Buffer.from('ALPHABK1');
const need = (v, n) => { if (!v) { console.error(`Missing ${n}`); process.exit(2); } return v; };
const key = (salt) => crypto.scryptSync(need(process.env.ALPHA_BACKUP_KEY, 'ALPHA_BACKUP_KEY (a long random passphrase)'), salt, 32);

function encrypt(buf) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(salt), iv);
  const ct = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), ct]);
}
function decrypt(buf) {
  if (buf.subarray(0, 8).compare(MAGIC) !== 0) throw new Error('Not an Alpha backup file');
  const salt = buf.subarray(8, 24), iv = buf.subarray(24, 36), tag = buf.subarray(36, 52);
  const d = crypto.createDecipheriv('aes-256-gcm', key(salt), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(buf.subarray(52)), d.final()]);
}
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');

async function upload(file) {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_KEY: k, SUPABASE_BUCKET: bucket } = process.env;
  if (!url || !k || !bucket) return false;
  const r = await fetch(`${url.replace(/\/$/, '')}/storage/v1/object/${bucket}/${path.basename(file)}`, { method: 'POST', headers: { Authorization: `Bearer ${k}`, apikey: k, 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' }, body: fs.readFileSync(file) });
  if (!r.ok) throw new Error(`Cloud upload failed: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return true;
}

async function create() {
  fs.mkdirSync(OUT, { recursive: true });
  const ts = stamp(); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-bk-'));
  const files = [];
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(DATA, 'alpha.db'));
    const snap = path.join(tmp, 'snap.db'); db.exec(`VACUUM INTO '${snap.replace(/'/g, "''")}'`); db.close();
    const f1 = path.join(OUT, `alpha-db-${ts}.bak.enc`); fs.writeFileSync(f1, encrypt(zlib.gzipSync(fs.readFileSync(snap)))); files.push(f1);
    const up = path.join(DATA, 'uploads');
    if (fs.existsSync(up) && fs.readdirSync(up).length) {
      const tgz = path.join(tmp, 'uploads.tgz'); execFileSync('tar', ['-czf', tgz, '-C', up, '.']);
      const f2 = path.join(OUT, `alpha-uploads-${ts}.tgz.enc`); fs.writeFileSync(f2, encrypt(fs.readFileSync(tgz))); files.push(f2);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  for (const f of files) { fs.chmodSync(f, 0o600); console.log('wrote', f, fs.statSync(f).size, 'bytes'); }
  let cloud = false; try { for (const f of files) cloud = (await upload(f)) || cloud; if (cloud) console.log('uploaded to cloud storage'); } catch (e) { console.error(e.message); process.exitCode = 1; }
  // retention: keep the newest KEEP sets of each kind
  for (const pre of ['alpha-db-', 'alpha-uploads-']) {
    const all = fs.readdirSync(OUT).filter((x) => x.startsWith(pre) && x.endsWith('.enc')).sort();
    for (const old of all.slice(0, Math.max(0, all.length - KEEP))) fs.rmSync(path.join(OUT, old));
  }
}
function verify(file) { const raw = decrypt(fs.readFileSync(need(file, 'backup file'))); const body = file.includes('-db-') ? zlib.gunzipSync(raw) : raw; console.log('OK - decrypted', body.length, 'bytes'); if (file.includes('-db-') && body.subarray(0, 15).toString() !== 'SQLite format 3') throw new Error('Decrypted data is not a SQLite database'); }
function restore(file, out) { const raw = decrypt(fs.readFileSync(need(file, 'backup file'))); fs.writeFileSync(need(out, 'output file'), file.includes('-db-') ? zlib.gunzipSync(raw) : raw, { mode: 0o600 }); console.log('restored to', out); }

const [cmd, a, b] = process.argv.slice(2);
(async () => {
  if (cmd === 'create') await create(); else if (cmd === 'verify') verify(a); else if (cmd === 'restore') restore(a, b);
  else { console.log('usage: node deploy/backup.js create | verify <file> | restore <file> <output>'); process.exit(1); }
})().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
