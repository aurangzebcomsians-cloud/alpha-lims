// Headless-Chrome crawl: opens every route, reports JS exceptions, console errors, failed API calls and visible error alerts.
// usage: BASE=http://localhost:4430 node docs/guide/tools/crawl.js [routes.json]
const { spawn } = require('child_process'); const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:4430';
const routes = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'; const PORT = 9700 + Math.floor(Math.random() * 200);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const prof = fs.mkdtempSync('/tmp/alpha-crawl-');
  const ch = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const p = t.find((x) => x.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch (_) {} await sleep(250); }
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = new Map(); let events = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') events.push('EXC ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).split('\n').slice(0, 2).join(' | ')); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') events.push('CONSOLE ' + d.params.args.map((a) => a.value || a.description || '').join(' ').slice(0, 200)); else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') events.push('LOG ' + d.params.entry.text.slice(0, 200)); else if (d.method === 'Network.responseReceived' && d.params.response.status >= 400 && d.params.response.url.includes('/api/')) events.push(`HTTP ${d.params.response.status} ${d.params.response.url.replace(BASE, '')}`); };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + '/' }); await sleep(1200);
  await ev(`fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'alpha'},body:JSON.stringify({username:'demo',password:'Alpha@2026'})}).then(r=>r.status)`);
  await ev(`localStorage.setItem('alpha.tour','done');1`);
  await send('Page.navigate', { url: BASE + '/' }); await sleep(1500);
  let bad = 0;
  for (const r0 of routes) {
    const r = typeof r0 === 'string' ? r0 : r0.hash; events = [];
    await ev(`location.hash=${JSON.stringify(r)};1`); await sleep(1500);
    if (r0.js) { await ev(r0.js); await sleep(1800); }
    const info = await ev(`JSON.stringify({err:(document.querySelector('.alert.err')||{}).textContent||'', h:(document.querySelector('.page-head h2')||{}).textContent||'', rows:document.querySelectorAll('.dg tbody tr').length, modal:!!document.querySelector('.modal'), text:document.body.innerText.length})`);
    const i = JSON.parse(info || '{}');
    const problems = [...new Set(events)];
    if (i.err) problems.push('ALERT ' + i.err.slice(0, 120));
    if (!i.h && !i.modal && i.text < 400) problems.push('EMPTY PAGE');
    if (problems.length) { bad++; console.log(`✗ ${r}\n    ${problems.join('\n    ')}`); } else console.log(`✓ ${r}  [${(i.h || '').slice(0, 30)}${i.modal ? ' +modal' : ''} rows=${i.rows}]`);
    await ev(`document.querySelectorAll('.overlay').forEach(o=>o.remove());1`);
  }
  console.log(`\n${routes.length} routes, ${bad} with problems`);
  ws.close(); ch.kill(); await sleep(600); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (_) {}
})().catch((e) => { console.error(e); process.exit(1); });
