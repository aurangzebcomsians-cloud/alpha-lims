# Changelog
All notable changes. Format follows Keep a Changelog; versions follow Semantic Versioning (MAJOR = breaking data/API change, MINOR = new capability, PATCH = fixes).

## [2.0.0] - 2026-10-19 - "Product engineering"
### Added
- `npm test` runs every suite (about 1,030 checks) against a throwaway database in one command; `npm run check` (syntax), `npm run routes` (API map), `npm run perf` (latency baseline), GitHub Actions CI, Dependabot.
- Observability: request IDs, structured JSON logs for errors and slow requests, `/api/health/live`, `/api/health/ready`, administrator-only `/api/metrics` (JSON or Prometheus), graceful shutdown.
- Product and engineering documentation (PRD, roadmap, backlog, architecture, quality, operations, ADRs) and the Product Engineering Handbook (PDF).
### Changed
- Unexpected server errors return a short reference instead of internals.

## [1.8.0] - 2026-10-18 - Security hardening
- Account lockout and rate limits, TOTP two-factor authentication with recovery codes, hashed idle-timeout sessions, password policy with Strict profile, strict CSP/HSTS headers, safe file serving, Security centre, encrypted backups, Docker/Caddy deployment, one-command server deployment, Render blueprint.

## [1.7.0] - 2026-10-18 - Video parity
- Every tab and form from the three workshop videos re-checked and expanded: customers, 8-tab projects, 7-tab quotations, confirmations with contract review, order window, edit-service form, document viewer, invoices/BoQ, deliveries, Incomplete/Complete activities, dashboards with cross-filters, equipment (5 tabs, calibration label), service catalogue, vehicles, registers, users.
- File manager with categories, check-out/in, ZIP download. Complete user guide and quick-start PDFs, packaged software.

## [1.6.0] - 2026-10-18 - Report centre
- 34 printable/saveable reports across 14 modules, saved settings and snapshots; completed/incomplete project views with journey tracker; optional Glass theme; seed3 completeness data.

## [1.5.0] - 2026-10-18 - Friendliness and printing
- Print on every list and page, skeleton loaders, quick tour, favourites, 9 more print documents.

## [1.4.0] - 2026-10-18 - New layout
- Sidebar navigation (ribbon kept as option), mobile and tablet responsive layout, Alpha's own module grouping.

## [1.3.0] - 2026-10-18 - Themes
- Eight colour palettes, light/dark/auto, coloured header, density; redesigned home dashboard.

## [1.2.0] - 2026-10-18 - LIMS depth
- Lab samples and custody, equipment linkage and calibration guard, instrument ingest API and datasets, payments and receivables, 14 dashboards, notifications, scheduling.

## [1.0.0] - 2026-10-18
- First release: customers to payment workflow modelled on the workshop videos, 50-record demo dataset.
