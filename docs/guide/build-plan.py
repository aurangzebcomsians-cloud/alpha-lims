#!/usr/bin/env python3
# Builds plan.html -> Alpha-Security-Scaling-Plan.pdf (reuses guide.css)
import html, os, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
def fig(name, cap, cls=''): return f'<figure class="{cls}"><img src="imgj/{name}.jpg"><figcaption>{html.escape(cap)}</figcaption></figure>'
def ul(*i): return '<ul>' + ''.join(f'<li>{x}</li>' for x in i) + '</ul>'
def steps(*i): return '<ol class="steps">' + ''.join(f'<li>{x}</li>' for x in i) + '</ol>'
def table(head, rows, cls=''): return f'<table class="t {cls}"><thead><tr>' + ''.join(f'<th>{h}</th>' for h in head) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r) + '</tr>' for r in rows) + '</tbody></table>'
def tip(t): return f'<div class="tip"><b>Important</b> {t}</div>'
def note(t): return f'<div class="note"><b>Good to know</b> {t}</div>'
ch = []
def add(n, t, b): ch.append((n, t, b))
DONE='<span style="color:#1f9d57;font-weight:700">Done</span>'; PLAN='<span style="color:#ea7a0b;font-weight:700">Planned</span>'

add('1','Executive summary', f'''
<p class="lead">No system can be made impossible to breach. The goal is to make an attack hard and expensive, limit the damage if one succeeds, detect it quickly, and recover fast. This document sets out what has been built into Alpha today, the architecture to grow into, and how to deploy it safely.</p>
<h3>Where Alpha stands today</h3>
{ul('<b>Hardened now:</b> account lockout and rate limits, two-factor authentication (authenticator app), hashed sessions with idle timeouts, password policy with a Strict profile, strict browser security headers (CSP, HSTS), safe file serving, a full security audit trail, a Security centre with a live health score, encrypted backups, and a locked-down container deployment.',
 '<b>Tested:</b> 45 dedicated security checks plus about 950 functional checks pass; every page and flow was exercised in a real browser under the strict policy.',
 '<b>Not yet done (honest):</b> independent penetration test, ISO 27001 / SOC 2, enterprise single sign-on, virus scanning of uploads, and the move from a single-node SQLite database to PostgreSQL for large-scale, multi-site use.')}
<h3>Decisions we recommend</h3>
{table(['Question','Recommendation'],[
 ['Where to host?','A managed container platform in a Saudi-compliant region (or an approved cloud region), behind Cloudflare. One container is enough for a laboratory today.'],
 ['When do we need to rebuild on a new stack?','Only when you need many sites or companies on one installation, very high concurrency, or enterprise SSO. Follow the phased roadmap (chapter 5) - phases 1 and 2 give most of the security benefit.'],
 ['What do we do before go-live?','Apply the Strict profile, enrol two-factor for every privileged user, remove demo accounts, enable HTTPS, schedule backups and test a restore, then commission a penetration test.']])}
''')

add('2','What is built into Alpha today', f'''
<p>Every control below is implemented, covered by automated tests and visible to administrators in the <b>Security centre</b>.</p>
{table(['Area','Control','Status'],[
 ['Sign-in','Per-account lockout (5 failures: 5 min, or 30 min in Strict); per-address failure limit; identical message for unknown user and wrong password; constant-time check; scrypt password hashing',DONE],
 ['Two-factor','Time-based one-time passwords (TOTP) for Google/Microsoft Authenticator, Authy and 1Password; 8 single-use recovery codes; a code cannot be replayed; secrets encrypted at rest with AES-256-GCM; can be made mandatory per role',DONE],
 ['Sessions','256-bit random token in an HttpOnly, SameSite, Secure cookie; only a SHA-256 hash is stored (a stolen database cannot be replayed); new token at every sign-in; idle timeout (4 h / 30 min Strict) and 12 h absolute; other devices are signed out on a password change; administrators can end sessions',DONE],
 ['Passwords','Length and mixed-character rules by profile; common-password and user-name checks; administrator-set passwords must be changed at first sign-in (Strict)',DONE],
 ['Browser protection','Strict Content-Security-Policy with no inline scripts, HSTS, frame, nosniff, referrer and permissions policies, cross-origin isolation, no-store caching on private responses; CSRF header on every state-changing request',DONE],
 ['Uploads','Only genuine PDF/PNG/JPEG/GIF/WebP files can open in the browser (magic-number check); everything else downloads; sandbox policy on every file response',DONE],
 ['Authorisation','Role-based permissions (editable), server-side checks on every action, approvals need a different person from the author',DONE],
 ['Audit and monitoring','Logins, failures, lockouts, MFA and password changes, policy changes and every business action are logged; the Security centre shows a health score, user protection status and recent events',DONE],
 ['Backups','Encrypted database and uploads (AES-256-GCM), retention, verify and restore commands, optional copy to Supabase Storage',DONE],
 ['Deployment','Docker image: non-root, read-only filesystem, no Linux capabilities, private network; automatic HTTPS through Caddy; health checks; daily backup service',DONE],
 ['Independent assurance','Penetration test, ISO 27001 / SOC 2 readiness',PLAN],
 ['Enterprise single sign-on','OIDC / SAML through an identity provider',PLAN],
 ['Upload malware scanning','Antivirus on every uploaded file',PLAN]])}
{fig('sec-centre','The Security centre: health score, policy, user protection and security events.')}
<div class="two">{fig('sec-mfa','Turning on two-factor authentication (QR code or setup key).')}{fig('sec-login','The sign-in page; the demo hint disappears in the Strict profile.')}</div>
''')

add('3','The two security profiles', f'''
{table(['Setting','Standard (demo friendly)','Strict (real use)'],[
 ['Password','8+ characters','12+ characters, 3 of 4 character classes, no common passwords or user name'],
 ['Idle timeout','4 hours','30 minutes'],
 ['Lockout after 5 failures','5 minutes','30 minutes'],
 ['Two-factor','Optional (can be required per role)','Required for administrators, managers and finance'],
 ['Admin-set passwords','Usable immediately','Must be changed at first sign-in'],
 ['Demo hint on sign-in page','Shown','Hidden']])}
<p>Switch under <i>Administration &rarr; Security centre &rarr; Policy</i>. A new installation created with <code>server/create-admin.js</code> starts in Strict.</p>
''')

add('4','Target architecture for scale', f'''
<p>Alpha today is one Node.js process with a SQLite file - simple, fast and secure for a single laboratory. To serve many sites or companies, grow into the architecture below. The existing automated tests and the written specifications are the contract that lets the move happen module by module without changing behaviour.</p>
<div class="flow"><div class="fs"><b>Users</b>browser, phone</div><div class="fa">&rarr;</div><div class="fs"><b>Edge</b>Cloudflare WAF, DDoS, TLS</div><div class="fa">&rarr;</div><div class="fs"><b>Load balancer</b>private network</div><div class="fa">&rarr;</div><div class="fs"><b>API containers</b>stateless, scale out</div></div>
<div class="flow"><div class="fs"><b>Identity provider</b>OIDC, MFA, passkeys</div><div class="fa">&harr;</div><div class="fs"><b>PostgreSQL</b>primary + replicas, row-level security</div><div class="fa">&harr;</div><div class="fs"><b>Redis + workers</b>PDFs, e-mail, imports</div><div class="fa">&harr;</div><div class="fs"><b>Object storage</b>private files, signed URLs, scanning</div></div>
{table(['Layer','Recommended choice','Why'],[
 ['Frontend','React + TypeScript (Vite), TanStack Query / Table','Large talent pool, type safety, Alpha screens map directly'],
 ['API','TypeScript on NestJS (or Fastify) with an OpenAPI contract','One language end to end, structured modules, validated inputs'],
 ['Database','PostgreSQL, managed (RDS / Cloud SQL / Azure) with point-in-time recovery','Row-level security, replicas, transactions, mature ecosystem'],
 ['Data access','Prisma or Drizzle with reviewed migrations','Parameterised queries by default, auditable schema changes'],
 ['Queues','Redis + BullMQ workers','PDF, e-mail, WhatsApp, exports and imports run in the background'],
 ['Files','S3-compatible private storage, short-lived signed URLs, antivirus scan','Never serve uploads from the app disk'],
 ['Instrument data','Postgres, or TimescaleDB / Parquet in object storage for big datasets','Large datasets must not slow transactions'],
 ['Identity','Keycloak, Auth0 or Cognito (OIDC) with MFA and passkeys','Do not maintain authentication yourself at scale'],
 ['Edge','Cloudflare WAF, DDoS protection, rate limiting, bot management','Stops most attacks before they reach you'],
 ['Hosting','Containers on Kubernetes or managed ECS; Terraform for all infrastructure','Repeatable, reviewable, rebuildable'],
 ['Observability','OpenTelemetry, Grafana / Datadog, Sentry, immutable central logs','Detecting an attack quickly matters as much as preventing it'],
 ['Multi-tenancy','One schema with tenant id and PostgreSQL row-level security; separate database for clients that require it','Isolation enforced by the database, not only by code']])}
{note('Supabase can accelerate phases 1 and 2 (managed Postgres, authentication, storage, row-level security), but it does not replace the security work above.')}
''')

add('5','Roadmap and effort', f'''
{table(['Phase','What it delivers','Effort (team of 3-5)'],[
 ['0 - Hardening (done)','Everything in chapter 2: MFA, lockouts, sessions, headers, encrypted backups, secure container','Done'],
 ['1 - Data layer','Move to PostgreSQL; expose a versioned, validated API; keep the current screens working; automated migration from SQLite','6-10 weeks'],
 ['2 - Identity and files','Single sign-on and managed MFA/passkeys; object storage with signed URLs and virus scanning; secrets manager and KMS','4-6 weeks'],
 ['3 - Frontend rebuild','React + TypeScript module by module (quotations and finance first), shared design system, component tests','12-16 weeks'],
 ['4 - Production platform','Kubernetes or managed containers, Terraform, WAF and private networking, observability, disaster recovery, load tests','6-8 weeks'],
 ['5 - Assurance','Independent penetration test, remediation, ISO 27001 / SOC 2 readiness, incident-response drills','Ongoing, 4-6 weeks first cycle']])}
<p><b>Total: roughly 5 to 8 months.</b> Phases 1 and 2 deliver most of the security benefit; phase 3 is mostly about maintainability and hiring.</p>
<h3>Migration approach (strangler pattern)</h3>
{steps('Freeze behaviour with the existing automated tests (about 1,000 checks) and the video-based specifications.','Introduce the new API and PostgreSQL behind the same URLs; migrate one module at a time (customers, then quotations, ...).','Run old and new side by side; switch each module when its tests pass against the new stack.','Retire the old server when the last module has moved.')}
''')

add('6','Compliance map (Saudi Arabia and general)', f'''
<p>Alpha handles customer, financial and test data for clients in the Kingdom. The table maps the main obligations to controls. It is guidance, not legal advice - confirm with your compliance officer.</p>
{table(['Requirement','What it expects','Alpha today / next step'],[
 ['PDPL (Personal Data Protection Law)','Lawful basis, access control, breach notification, retention, rights of the person','Access control, audit trail and encryption in place; add a data-retention schedule, privacy notice and breach procedure; host personal data in-Kingdom or in an approved region'],
 ['NCA ECC (Essential Cybersecurity Controls)','Governance, identity and access, network and application security, logging, backup, incident response','Identity, logging, backups, application controls in place; add policies, asset register, vulnerability management, SIEM forwarding'],
 ['ZATCA e-invoicing (Phase 2)','Structured XML invoices, cryptographic stamp, QR, clearance / reporting to ZATCA','Bilingual tax invoice with QR is produced; full XML signing and API clearance is a separate integration project'],
 ['ISO/IEC 17025 (laboratory competence)','Traceable records, approvals by competent staff, controlled documents','Calibration traceability, approval cycles, audit trail, document control in place'],
 ['ISO/IEC 27001 / SOC 2','Management system for information security, independently audited','Controls map to Annex A; certification is a later, process-heavy step']])}
''')

add('7','Deploying Alpha securely', f'''
<h3>Option A - Docker Compose on a server (recommended)</h3>
{steps('Prepare a Linux server with Docker, a domain pointing to it, and ports 80/443 open.','Copy the project, run <code>cp .env.example .env</code> and edit it: <code>ALPHA_DOMAIN</code>, <code>ALPHA_SECRET_KEY</code>, <code>ALPHA_BACKUP_KEY</code>, and the first administrator.','Run <code>docker compose up -d --build</code>. Caddy fetches the HTTPS certificate automatically.','Sign in at your domain, enrol two-factor when asked, then open <i>Security centre</i> and bring the health score to 100%.','Create real users, switch off or delete every demo account, and test a backup restore.')}
<pre>cp .env.example .env
docker compose up -d --build
docker compose logs -f app
docker compose exec backup node deploy/backup.js verify /backups/&lt;file&gt;.bak.enc</pre>
<h3>Hardening checklist</h3>
{table(['#','Item','Where'],[
 ['1','Serve only over HTTPS; set ALPHA_TRUST_PROXY for your proxy','Caddy / compose'],
 ['2','Strict profile on; two-factor for every privileged account','Security centre'],
 ['3','Demo accounts removed or passwords changed','Users / Security centre'],
 ['4','ALPHA_SECRET_KEY and ALPHA_BACKUP_KEY set, stored in a password manager or secrets manager','.env'],
 ['5','Daily encrypted backups running; restore tested','backup service'],
 ['6','WAF / DDoS layer in front; origin restricted to it','Cloudflare'],
 ['7','Operating system and Docker images updated monthly','Server'],
 ['8','Only 80/443 open; SSH by key only, from known addresses','Firewall'],
 ['9','Monitoring and alerts on failed sign-ins and health checks','Security centre / uptime monitor'],
 ['10','Penetration test before go-live and after major changes','Third party']])}
<h3>Operations runbook</h3>
{ul('<b>Suspected account compromise:</b> Security centre &rarr; Sign out and Reset 2FA for the user, force a new password, review recent events.','<b>Lost phone:</b> the user signs in with a recovery code; if none are left an administrator resets two-factor.','<b>Staff leaves:</b> deactivate the user the same day (Users) and sign them out everywhere.','<b>Key rotation:</b> change ALPHA_BACKUP_KEY for new backups (keep the old key to restore old ones); changing ALPHA_SECRET_KEY requires users to enrol two-factor again.','<b>Disaster recovery:</b> install the same version, restore the encrypted database and uploads (<code>deploy/backup.js restore</code>), start, verify in the Security centre.')}
{tip('Keep ALPHA_SECRET_KEY and ALPHA_BACKUP_KEY somewhere safe and separate from the server. Without the backup key, backups cannot be restored.')}
''')

add('8','Limits and next steps', f'''
{ul('Alpha has not been independently penetration-tested. Commission one before storing real client data on the internet.','SQLite is a single-node database. It is excellent for one laboratory (hundreds of thousands of records), but it cannot be shared by several servers. Phase 1 removes this limit.','The built-in login is solid for one organisation; large organisations should use single sign-on through an identity provider (phase 2).','Certifications (ISO 27001, SOC 2) need policies, training and an external audit in addition to technical controls.')}
<h3>Recommended next three steps</h3>
{steps('Deploy with Docker Compose on a server in your preferred region and bring the Security centre score to 100%.','Commission a penetration test and fix the findings.','Decide the date for phase 1 (PostgreSQL and API) based on how many sites and users you expect in the next 12 months.')}
''')

toc = ''.join(f'<li><span class="n">{n}</span><span>{t}</span></li>' for n, t, _ in ch)
body = ''.join(f'<section class="chapter"><div class="chap-head"><span class="cn">{n}</span><h1>{t}</h1></div>{b}</section>' for n, t, b in ch)
today = datetime.date.today().strftime('%d %B %Y')
css = open(os.path.join(HERE, 'guide.css')).read().replace('page " counter(page)', 'page " counter(page)').replace('User Guide', 'Security &amp; Scaling Plan')
doc = f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Alpha LIMS - Security, Scaling and Deployment Plan</title><style>{css}</style></head><body>
<section class="cover"><div class="cv-top"><div class="logo">&alpha;</div><div><b>Alpha</b><small>LABORATORY INFORMATION MANAGEMENT SYSTEM</small></div></div>
<div class="cv-mid"><h1>Security, Scaling &amp; Deployment Plan</h1><p>What is protected today, the architecture to grow into, and how to deploy Alpha safely.</p></div>
<div class="cv-bot"><div>Version 1.0<br>{today}</div><div class="cv-demo">Confidential<br><b>For the system owner</b></div></div></section>
<section class="toc"><h1>Contents</h1><ol>{toc}</ol></section>{body}</body></html>'''
open(os.path.join(HERE, 'plan.html'), 'w').write(doc)
print('plan.html', len(doc) // 1024, 'KB')
