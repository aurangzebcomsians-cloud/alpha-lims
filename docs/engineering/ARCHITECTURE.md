# Alpha LIMS - Architecture

## Overview
```
 Browser (ES modules, no build) ── HTTPS ──► Caddy / Cloudflare (TLS, WAF)
                                                │
                                         Node.js 24 + Express 5
   ┌──────────────┬───────────────┬─────────────┴───────────┬────────────────┐
   security.js    routes / x-*.js  domain*.js (rules)        print.js         observability.js
   (auth, MFA,    (HTTP, role      (workflows, numbering,    (server HTML      (request ids, logs,
   headers)       checks)          calculations)             documents, QR)    health, metrics)
                                          │
                                   db.js (node:sqlite, WAL, re-entrant tx, audit)
                                          │
                    data/alpha.db   data/uploads/   data/secret.key   backups/*.enc
```
- **Single process, single file database** keeps operations trivial (one container, one volume). SQLite in WAL mode handles hundreds of concurrent readers; writes are serialised and fast (see PERFORMANCE below).
- **Front end** is plain ES modules served as static files; a hash router loads page modules on demand; shared kit (`form.js`, `grid.js`, `ui.js`, `util.js`) gives every screen the same behaviour (tabs, filters, print, export).
- **Security by layers:** CSP and headers (all responses), session + MFA gate (`requireUser`), role capability checks (`need`), CSRF header, audit trail, rate limits.

## Key design decisions
See `docs/adr/`. In short: SQLite + Node built-ins (ADR-1), vanilla front end (ADR-2), additive schema files (ADR-3), per-area server modules (ADR-4), server-rendered printables (ADR-5), security profiles and MFA (ADR-6), container + Caddy deployment (ADR-7).

## Data model (main aggregates)
customers → projects → quotations (lines) → confirmations (lines) → orders → order_items (activities) → reports → deliveries; order_items → invoice_lines → invoices → payments; samples → sample_tests; equipment → equipment_events / activity_equipment / datasets; users → roles → capabilities; audit; files (entity, entity_id).
Document numbers: `number(prefix, date, width)` gives `PREFIX-YY-00001`, counter per prefix per year.

## Request lifecycle
1. `observability.middleware` assigns a request id and starts timing.
2. `security.headers` sets CSP/HSTS etc.; `/api` rate limit.
3. Public routes: login, MFA, health, public config.
4. `requireUser`: session lookup (hashed token, idle/absolute expiry), CSRF header check on writes, MFA/password gate.
5. Route handler → `need(user, cap)` → domain function inside `tx()` → `audit()`.
6. Errors: `HttpError` becomes a clean message; anything else is logged with the request id and returned as a reference.

## Scaling path
Stateless API + PostgreSQL + object storage + managed identity (roadmap E-14/E-15/E-13). The domain layer is written against a small synchronous `q` interface, so the migration is a controlled change in `db.js` plus async conversion module by module, protected by the existing suites.

## Performance baseline (reference seed, `npm run perf`)
Worst p95 across 16 key endpoints ≈ 70 ms at concurrency 8; typical list endpoints 20-45 ms p95. Budget: 300 ms.
