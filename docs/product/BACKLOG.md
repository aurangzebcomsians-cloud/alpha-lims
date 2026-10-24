# Alpha LIMS - Product backlog
Priority: **M** must, **S** should, **C** could. Size: S (days), M (1-2 weeks), L (3-6 weeks), XL (>6 weeks).

| ID | Epic | Pri | Size | Acceptance criteria (summary) |
|---|---|---|---|---|
| E-01 | Pilot hardening checklist | M | S | Strict profile on; every privileged user has MFA; no demo accounts; Security centre score 100%; checklist signed |
| E-02 | Production deployment | M | M | Server with HTTPS and domain; daily encrypted backup; restore drill documented and passed; monitoring on `/api/health/ready` |
| E-03 | Penetration test | M | M | Independent test report; all high/critical findings fixed and retested |
| E-04 | Data import | M | M | Upload Excel/CSV for customers, contacts, services, equipment; preview with row errors; idempotent re-import; audit entry per import |
| E-05 | Audit export | S | S | Filter audit by user/date/entity, export CSV/PDF; tamper-evident hash chain |
| E-06 | Guided tours | S | M | Tour per module (first visit), restartable from Help; analytics of completion |
| E-07 | Empty-state guidance | C | S | Every list has a helpful empty state with the next action |
| E-08 | Server-side e-mail | M | M | SMTP/API settings; templates for quotation, report, delivery, invoice, reminders; send log with status; bounce handling; attachments from stored documents |
| E-09 | WhatsApp Business | C | M | Template messages for delivery notices; opt-in recorded; log |
| E-10 | ZATCA phase 2 | M | XL | UBL XML generated, cryptographically stamped, QR per spec, cleared/reported via API, status stored; sandbox then production |
| E-11 | PDF viewer tools | S | L | Append/delete/rotate pages, annotations, header/footer; saved as new document version; permissions respected |
| E-12 | Customer portal | S | XL | Customer login (MFA), project status, approved reports, quotation approval; scoped data isolation tested |
| E-13 | Single sign-on | S | M | OIDC login with role mapping; local login can be disabled |
| E-14 | PostgreSQL + API service | M | XL | Same behaviour (all suites pass) on Postgres; migration tool from SQLite; p95 budget met at 100 concurrent users |
| E-15 | Object storage + antivirus | S | M | Uploads in private bucket with signed URLs; malware scan before availability |
| E-16 | Multi-tenancy | C | L | Row-level security; tenant isolation tests; per-tenant branding and numbering |
| E-17 | Field PWA with offline | S | XL | Record activities/samples offline; conflict-safe sync; installs on phone |
| E-18 | Arabic UI (RTL) | S | L | Full RTL layout and translations switchable per user; prints bilingual |
| E-19 | Forecasting | C | M | Cash forecast from receivables and pipeline; workload forecast from schedule |
| E-20 | Instrument drift alerts | C | M | Detect calibration drift from ingested data; notify quality manager |
| E-21 | ERP connector | C | L | Push approved invoices and payments; idempotent; error queue |
| E-22 | Public API + webhooks | C | L | API keys with scopes, rate limits, OpenAPI docs, signed webhooks |

## Technical backlog
| ID | Item | Pri | Size |
|---|---|---|---|
| T-01 | Split `domain.js` (large) into per-area modules without behaviour change | S | M |
| T-02 | Replace remaining synchronous per-row queries in list endpoints with set-based SQL | S | M |
| T-03 | Browser end-to-end tests (Playwright) for the top 10 flows | S | L |
| T-04 | Type definitions (JSDoc/TypeScript check) for domain objects | C | M |
| T-05 | OpenAPI document generated from routes | S | M |
| T-06 | Structured log shipping and dashboards (Grafana/Loki) | S | M |
| T-07 | Load test at 100 concurrent users with realistic mix | S | S |
| T-08 | Accessibility audit and fixes (WCAG 2.1 AA) | S | M |

## Known gaps from the training videos (not built)
Word add-in; PDF page editing in the viewer; ZATCA clearance; real e-mail sending; ERP transfer (stubbed); scanner capture.
