# Alpha · Laboratory Information Management System (LIMS)

Geophysical and materials laboratory LIMS built from the Workshop Day 1-3 tutorials. Navigation mirrors the original terminal:
ribbon tabs **General, Materials Testing, Geotechnical Investigation, Calibration, Configuration & Settings, Fleet Manager, Dashboards, Security, Options**.

- **Stack:** Node 24 (built-in SQLite), Express, vanilla JS front end (no build step), Chart.js, Inter font (all served locally).
- **Run:** `npm install && npm run seed && npm start` -> http://localhost:4300
- **Sample data:** `npm run reseed` wipes and rebuilds everything. `node server/seed2.js`, `seed2b.js` and `seed3.js` are additive and idempotent (seed3 completes descriptive fields, attaches PDF documents, adds datasets/payments and a mix of completed and incomplete projects).
- **Service (macOS):** `~/Library/LaunchAgents/com.alpha.lims.plist` runs `deploy/run.sh` (port 4300, all interfaces). Logs: `~/Library/Logs/alpha-lims/app.log`.
- **Tests:** `test/e2e.js` (workflow) and `test/e2e2.js` (equipment, lab, payments, ...) run against a throwaway database (see the headers).
- **Backups:** Options -> Backup & System (administrator) or `backups/`.

## Highlights
- Quotation -> confirmation -> order -> field activity -> report approval -> delivery -> bill of quantity / tax invoice -> payment.
- **Equipment linkage:** instruments (field and laboratory) assigned to every activity and lab test, calibration checked at the survey date,
  double-booking guard, calibration/maintenance history, impact analysis, QR labels, field-data import with quality checks and charts,
  and an **Instrument Hub** (API keys, `POST /api/ingest/datasets`, heartbeat) so instruments or field laptops can push data.
- **Laboratory:** samples with chain of custody, storage, tests against specification, result review, disposal program, in-situ and concrete/asphalt tests.
- **Layout:** modern left sidebar by default (own grouping: Clients & sales, Project delivery, Laboratory, Equipment & data, Approvals & quality, Finance, Fleet, Analytics, Library, Administration), collapsible to an icon rail, with a bottom navigation bar on phones. The classic ribbon is still available (palette button -> Navigation layout). Responsive from phone to wide desktop.
- **Printing:** every list has a Print button (all filtered rows, company header, totals), every page has a Print page button with a clean print stylesheet, and records have formal printable documents (quotation, confirmation, order sheet, report, delivery receipt, bill of quantity / tax invoice, payment receipt, customer profile and statement, project sheet, sample label & custody sheet, equipment label and history sheet, field test, field report, NCR form).
- **Friendly UI:** skeleton loading, page icons, favourites (star a page), quick tour, clearer form errors.
- **Themes:** 8 colour palettes (Emerald, Ocean, Indigo, Violet, Rose, Sunset, Teal, Graphite) x light/dark/auto x light or coloured header, chosen from the palette button in the header (or Options -> Preferences). Click the active ribbon tab to hide/show the ribbon.
- Quality control (NCR/CAPA), inquiries, field reports, work tasks, mail-campaign audiences, drilling, fuel log, 14 dashboards, notifications, command palette (Ctrl/Cmd+K), dark mode.

## Demo logins (password for all: `Alpha@2026`)
| User | Role |
|---|---|
| `demo` | Administrator |
| `manager.demo` | Department manager (final approvals, configuration) |
| `checker.demo` | Technical checker |
| `engineer.demo` | Engineer |
| `finance.demo` | Finance |
| `viewer.demo` | Read-only |

Change or remove these accounts under Security -> Users before real use.


## v6 additions
- **Completed / Incomplete projects**: every project has a computed state (completed, in progress, not started, opportunity) and a progress %, shown as pills and progress bars on Projects, with a *journey tracker* and *what's left* list on each project and a donut on the home dashboard.
- **Report centre** (`#/rpt`, sidebar group *Reports*): 34 reports across 14 modules (customers, projects, quotations, confirmations/orders, activities, technical reports, deliveries, finance, laboratory, equipment, quality, field/geotech, fleet, people). Each has filters, summary tiles, a sortable grid, **Print / Save as PDF**, **Excel**, **CSV**, and can be **saved** as live settings or a frozen snapshot (`#/rpt/saved`). Engine: `server/reports.js`; tests: `test/e2e3.js`.
- **Glass surface style** (optional): Preferences/palette popover > Surface style > Glass over landscape. Frosted panels over a landscape background; data grids stay near-opaque for legibility.


## v7 - parity with the tutorial videos (every tab and form)
Every screen shown in the three workshop videos was re-checked and Alpha's equivalent expanded, in Alpha's own style (in-window tabs, side summary panels, status dots/chips):
- **Front office** (`x-frontoffice.js`, `pages/customers.js`, `projects.js`, `files.js`): customer form (2 tabs), contacts, project form with 8 tabs, tabbed detail pages, file manager with categories, check-out/in, zip download, paste/capture.
- **Quotes & confirmations** (`x-quotes.js`, `quotations.js`, `confirmations.js`, `qapprovals.js`): 7-tab quote window, line picker, 'Proposal for ...' print, approval queue, confirm dialog, contract review.
- **Orders, services, reports** (`x-orders.js`, `orders.js`, `order-window.js`, `order-service.js`, `docviewer.js`, `report-approvals.js`): order window tabs, edit-service form, report chain with document viewer and stamped print, binder/packager.
- **Finance & deliveries** (`x-finance.js`, `invoices.js`, `deliveries.js`): financial transactions list, invoice window (header/lines/additional), BoQ/tax invoice print, delivery window, receipt PDF, send log.
- **Activity screens & dashboards** (`x-activities.js`, `x-dash.js`, `activities.js`, `dashboards.js`): Incomplete / Complete activities, binder, authority-upload log, dashboards with period strip, cross-filters and per-widget export.
- **Configuration** (`x-config.js`, `config.js`, `equip-form.js`, `masters.js`, `cfg-kit.js`): employees, equipment (5 tabs + schedule + label), service catalogue (5 tabs), vehicles, registers, users.
Each area has its own schema file (`server/schema/`), seed (`server/seed4*.js`, run by `deploy/run.sh` and after `seed.js`) and test (`test/e2e-*.js`).
- **Guide & package:** `docs/guide/` builds the PDF user guide (`python3 docs/guide/build.py`, screenshots via `docs/guide/tools/shoot.js`); `deploy/make-package.sh` builds `Alpha-LIMS-Package.zip` (software + demo data + guides + start scripts). The PDFs are also served from the app (Help centre).


## v8 - security hardening, backups and container deployment
See `SECURITY.md`, `DEPLOYMENT.md` and `docs/guide/Alpha-Security-Scaling-Plan.pdf`. New: `server/security.js` (lockout, rate limits, TOTP two-factor, password policy, strict headers/CSP, hashed idle-timeout sessions, Security centre API), `public/js/pages/security.js` (Security centre + MFA set-up), `deploy/backup.js` (AES-256-GCM encrypted backups, verify/restore, optional Supabase upload), `server/create-admin.js`, `Dockerfile`, `docker-compose.yml` (Caddy HTTPS, non-root read-only containers, daily backup service), `.env.example`. Test: `test/e2e-sec.js` (45 checks).


## v9 - product engineering (2.0.0)
`npm test` (1,030 checks, throwaway DB), `npm run check`, `npm run routes` (docs/api/routes.md), `npm run perf`; GitHub Actions CI + Dependabot; observability (`/api/health/live|ready`, admin `/api/metrics`, request ids, JSON logs, graceful shutdown); docs: `docs/product/` (PRD, roadmap, backlog), `docs/engineering/` (architecture, quality, operations), `docs/adr/`, `CONTRIBUTING.md`, `CHANGELOG.md`; PDF handbook `docs/guide/Alpha-Product-Engineering-Handbook.pdf`.
