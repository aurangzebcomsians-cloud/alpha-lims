// Drives headless Google Chrome over CDP (no npm deps): logs in to a running Alpha and screenshots a list of routes.
// usage: BASE=http://localhost:4420 node docs/guide/tools/shoot.js [shots.json]
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:4300';
const OUT = process.env.OUT || path.join(__dirname, '..', 'img');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333 + Math.floor(Math.random() * 300);
const shots = JSON.parse(fs.readFileSync(process.argv[2] || path.join(__dirname, 'shots.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const prof = fs.mkdtempSync('/tmp/alpha-chrome-');
  const ch = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--no-first-run', '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
  let ws;
  for (let i = 0; i < 40; i++) { try { const t = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const p = t.find((x) => x.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch (_) {} await sleep(250); }
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await send('Page.enable'); await send('Runtime.enable');
  const view = async (w, h, mobile) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!mobile });
  await view(1440, 900);
  await send('Page.navigate', { url: BASE + '/' }); await sleep(1500);
  await ev(`fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'alpha'},body:JSON.stringify({username:'demo',password:'Alpha@2026'})}).then(r=>r.status)`);
  await ev(`localStorage.setItem('alpha.tour','done');localStorage.setItem('alpha.theme','light');localStorage.setItem('alpha.surface','solid');localStorage.setItem('alpha.palette','emerald');1`);
  let n = 0;
  for (const s of shots) {
    const w = s.w || 1440, h = s.h || 900; await view(w, h, w < 700);
    await send('Page.navigate', { url: BASE + '/' }); await sleep(900);
    if (!s.nologin) await ev(`fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'alpha'},body:JSON.stringify({username:'demo',password:'Alpha@2026'})}).then(r=>r.status)`);
    await ev(`localStorage.setItem('alpha.surface','solid');localStorage.setItem('alpha.theme','light');1`);
    if (s.url) { await send('Page.navigate', { url: BASE + s.url }); }
    else { await ev(`location.hash=${JSON.stringify(s.hash)};1`);
    if (!s.nologin) { await ev('location.reload();1'); await sleep(1200); } }
    await sleep(s.wait || 1800);
    if (s.js) { await ev(s.js); await sleep(s.after || 900); }
    if (s.full) { const hgt = await ev(`Math.min(document.querySelector('#content, main, .content')?.scrollHeight||document.body.scrollHeight, 2400)`); await view(w, Math.max(h, (hgt || h) + 80), w < 700); await sleep(500); }
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, s.name + '.png'), Buffer.from(r.result.data, 'base64')); n++;
    process.stdout.write(`${s.name} `);
  }
  console.log(`\n${n} screenshots`);
  ws.close(); ch.kill(); await sleep(800); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (_) {}
})().catch((e) => { console.error(e); process.exit(1); });
