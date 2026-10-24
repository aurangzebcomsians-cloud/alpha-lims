#!/usr/bin/env node
// One command: seeds a throwaway database, starts a server on a free port, runs every suite, prints a summary.
//   npm test            (all suites)       node test/run-all.js e2e-sec e2e3   (selected suites)
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path'); const net = require('net');
const ROOT = path.join(__dirname, '..');
const ALL = ['e2e', 'e2e2', 'e2e3', 'e2e-a', 'e2e-b', 'e2e-c1', 'e2e-c2', 'e2e-d', 'e2e-e', 'e2e-obs', 'e2e-sec'];
const want = process.argv.slice(2).filter((x) => !x.startsWith('-')); const suites = want.length ? want : ALL;
const free = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-test-')); const port = await free(); const env = { ...process.env, ALPHA_DATA: data, PORT: String(port), NODE_ENV: 'test' };
  process.stdout.write('Seeding a throwaway database... ');
  const seed = spawnSync('node', ['server/seed.js'], { cwd: ROOT, env, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('FAILED\n' + seed.stderr.slice(-800)); process.exit(1); }
  console.log('ok');
  const srv = spawn('node', ['server/index.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + '/api/health')).ok) break; } catch (_) {} await new Promise((r) => setTimeout(r, 250)); }
  const rows = []; let failed = 0; const t0 = Date.now();
  for (const s of suites) {
    const f = path.join(__dirname, s + '.js'); if (!fs.existsSync(f)) { console.log(`skip ${s} (no such suite)`); continue; }
    const t = Date.now(); const r = spawnSync('node', [f], { cwd: ROOT, env: { ...env, BASE: base }, encoding: 'utf8', maxBuffer: 64e6 });
    const out = (r.stdout || '') + (r.stderr || ''); const m = /(\d+) passed, (\d+) failed/.exec(out);
    const pass = m ? +m[1] : 0, fail = m ? +m[2] : 1; if (fail || r.status !== 0) failed++;
    rows.push([s, pass, fail, ((Date.now() - t) / 1000).toFixed(1) + 's']);
    console.log(`${fail || r.status ? '✗' : '✓'} ${s.padEnd(9)} ${String(pass).padStart(4)} passed ${String(fail).padStart(3)} failed  ${((Date.now() - t) / 1000).toFixed(1)}s`);
    if (fail || r.status !== 0) console.log(out.split('\n').filter((l) => /FAIL|Error|error/.test(l)).slice(0, 12).map((l) => '    ' + l).join('\n'));
  }
  srv.kill(); await new Promise((r) => setTimeout(r, 300)); fs.rmSync(data, { recursive: true, force: true });
  const total = rows.reduce((a, r) => a + r[1], 0);
  console.log(`\n${failed ? 'FAILED' : 'ALL PASSED'}: ${total} checks in ${rows.length} suites, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  if (failed && /Error|EADDR/.test(log)) console.log('--- server log tail ---\n' + log.split('\n').slice(-8).join('\n'));
  process.exit(failed ? 1 : 0);
})();
