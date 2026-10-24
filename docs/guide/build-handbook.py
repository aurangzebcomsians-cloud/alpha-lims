#!/usr/bin/env python3
# Builds the Product Engineering Handbook PDF from the repository's Markdown documents.
import html, os, re, glob, datetime
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
def inline(t):
    t = html.escape(t, quote=False)
    t = re.sub(r'`([^`]+)`', r'<code>\1</code>', t)
    t = re.sub(r'\*\*([^*]+)\*\*', r'<b>\1</b>', t)
    t = re.sub(r'(?<![*\w])\*([^*\n]+)\*(?![*\w])', r'<i>\1</i>', t)
    t = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'\1', t)
    return t
def md(src, shift=0):
    out = []; lines = src.split('\n'); i = 0
    while i < len(lines):
        l = lines[i]
        if l.startswith('```'):
            j = i + 1; buf = []
            while j < len(lines) and not lines[j].startswith('```'): buf.append(lines[j]); j += 1
            out.append('<pre>' + html.escape('\n'.join(buf)) + '</pre>'); i = j + 1; continue
        m = re.match(r'^(#{1,4}) (.*)', l)
        if m:
            lv = min(4, len(m.group(1)) + shift); tag = {1: 'h2 class="h2"', 2: 'h2 class="h2"', 3: 'h3', 4: 'h4'}[lv]; out.append(f'<{tag}>{inline(m.group(2))}</{tag.split()[0]}>'); i += 1; continue
        if l.startswith('|') and i + 1 < len(lines) and re.match(r'^\|[\s:-]+\|', lines[i + 1]):
            head = [c.strip() for c in l.strip().strip('|').split('|')]; rows = []; j = i + 2
            while j < len(lines) and lines[j].startswith('|'): rows.append([c.strip() for c in lines[j].strip().strip('|').split('|')]); j += 1
            out.append('<table class="t"><thead><tr>' + ''.join(f'<th>{inline(h)}</th>' for h in head) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join((f'<td style="white-space:nowrap">{inline(c)}</td>' if re.match(r'^[A-Z]{1,2}-\d+$', c) else f'<td>{inline(c)}</td>') for c in r) + '</tr>' for r in rows) + '</tbody></table>'); i = j; continue
        if re.match(r'^\s*[-*] ', l):
            items = []
            while i < len(lines) and re.match(r'^\s*[-*] ', lines[i]): items.append(inline(re.sub(r'^\s*[-*] ', '', lines[i]))); i += 1
            out.append('<ul>' + ''.join(f'<li>{x}</li>' for x in items) + '</ul>'); continue
        if re.match(r'^\d+\. ', l):
            items = []
            while i < len(lines) and re.match(r'^\d+\. ', lines[i]): items.append(inline(re.sub(r'^\d+\. ', '', lines[i]))); i += 1
            out.append('<ol class="steps">' + ''.join(f'<li>{x}</li>' for x in items) + '</ol>'); continue
        if l.strip() == '': i += 1; continue
        para = [l]; i += 1
        while i < len(lines) and lines[i].strip() and not re.match(r'^(#|\||```|\s*[-*] |\d+\. )', lines[i]): para.append(lines[i]); i += 1
        out.append('<p>' + inline(' '.join(para)) + '</p>')
    return '\n'.join(out)
def rd(p): return open(os.path.join(ROOT, p)).read()
def strip_h1(s): return re.sub(r'^# .*\n', '', s, count=1)
adrs = ''.join('<h3>' + html.escape(re.match(r'# (.*)', rd(f).split('\n')[0]).group(1)) + '</h3>' + md(strip_h1(rd(f)), 1) for f in sorted(os.path.relpath(x, ROOT) for x in glob.glob(os.path.join(ROOT, 'docs/adr/0*.md'))))
chapters = [
 ('1', 'Product requirements', md(strip_h1(rd('docs/product/PRD.md')), 0)),
 ('2', 'Roadmap', md(strip_h1(rd('docs/product/ROADMAP.md')), 0)),
 ('3', 'Backlog', md(strip_h1(rd('docs/product/BACKLOG.md')), 0)),
 ('4', 'Architecture', md(strip_h1(rd('docs/engineering/ARCHITECTURE.md')), 0)),
 ('5', 'Architecture decisions', '<p>Short records of decisions that are hard to reverse.</p>' + adrs),
 ('6', 'Quality strategy', md(strip_h1(rd('docs/engineering/QUALITY.md')), 0)),
 ('7', 'Operations', md(strip_h1(rd('docs/engineering/OPERATIONS.md')), 0)),
 ('8', 'Engineering practice', md(strip_h1(rd('CONTRIBUTING.md')), 0)),
 ('9', 'Security', md(strip_h1(rd('SECURITY.md')), 0)),
 ('10', 'Deployment', md(strip_h1(rd('DEPLOYMENT.md')), 0)),
 ('11', 'Change history', md(strip_h1(rd('CHANGELOG.md')), 0)),
]
toc = ''.join(f'<li><span class="n">{n}</span><span>{t}</span></li>' for n, t, _ in chapters)
body = ''.join(f'<section class="chapter"><div class="chap-head"><span class="cn">{n}</span><h1>{t}</h1></div>{b}</section>' for n, t, b in chapters)
today = datetime.date.today().strftime('%d %B %Y')
css = open(os.path.join(HERE, 'guide.css')).read().replace('User Guide', 'Product Engineering Handbook')
css += "\nh4{font-size:10.5pt;margin:4mm 0 1.5mm;color:#14331f}table.t td,table.t th{font-size:8.6pt}\n"
doc = f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Alpha LIMS - Product Engineering Handbook</title><style>{css}</style></head><body>
<section class="cover"><div class="cv-top"><div class="logo">&alpha;</div><div><b>Alpha</b><small>LABORATORY INFORMATION MANAGEMENT SYSTEM</small></div></div>
<div class="cv-mid"><h1>Product Engineering Handbook</h1><p>Requirements, roadmap, backlog, architecture, decisions, quality, operations, security and deployment in one place.</p></div>
<div class="cv-bot"><div>Version 2.0.0<br>{today}</div><div class="cv-demo">Living documents<br><b>docs/ in the repository</b></div></div></section>
<section class="toc"><h1>Contents</h1><ol>{toc}</ol></section>{body}</body></html>'''
open(os.path.join(HERE, 'handbook.html'), 'w').write(doc); print('handbook.html', len(doc) // 1024, 'KB')
