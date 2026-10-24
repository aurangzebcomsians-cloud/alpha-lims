#!/usr/bin/env node
// Fast static check: every server file parses as CommonJS and every browser file parses as an ES module.
const { spawnSync } = require('child_process'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..'); let bad = 0, n = 0;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['node_modules', 'img', 'imgj', 'vendor'].includes(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
for (const f of [...walk(path.join(ROOT, 'server')), ...walk(path.join(ROOT, 'deploy')), ...walk(path.join(ROOT, 'test')), ...walk(path.join(ROOT, 'scripts'))].filter((x) => x.endsWith('.js'))) { n++; const r = spawnSync('node', ['--check', f], { encoding: 'utf8' }); if (r.status) { bad++; console.log('✗', path.relative(ROOT, f), '\n', r.stderr.split('\n').slice(0, 4).join('\n')); } }
for (const f of walk(path.join(ROOT, 'public', 'js')).filter((x) => x.endsWith('.js') && !x.endsWith('boot.js'))) { n++; const r = spawnSync('node', ['--input-type=module', '--check'], { input: fs.readFileSync(f), encoding: 'utf8' }); if (r.status) { bad++; console.log('✗', path.relative(ROOT, f), '\n', r.stderr.split('\n').slice(0, 4).join('\n')); } }
console.log(bad ? `${bad} file(s) with syntax errors (of ${n})` : `Syntax OK - ${n} files`); process.exit(bad ? 1 : 0);
