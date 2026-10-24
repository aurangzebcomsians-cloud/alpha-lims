# Alpha LIMS - Roadmap
Outcome-oriented, reviewed monthly. Dates are targets, not promises.

## Now (next 4-6 weeks) - make it safe to run with real data
| Theme | Outcome | Epics |
|---|---|---|
| Go-live readiness | A pilot laboratory can run Alpha with real data safely | E-01 Pilot hardening checklist, E-02 Production deployment (server + HTTPS + backups), E-03 Penetration test and fixes |
| Trust | Staff trust the numbers | E-04 Data import (customers, services, equipment from Excel), E-05 Audit export |
| Usability | New users productive in one hour | E-06 In-app guided tours per module, E-07 Empty-state guidance |

## Next (2-4 months) - integrations and reach
| Theme | Outcome | Epics |
|---|---|---|
| Communication | Quotes, reports and receipts leave the system without copy-paste | E-08 Server-side e-mail (SMTP/API) with templates and delivery log, E-09 WhatsApp Business messages |
| Compliance | Tax invoices accepted by ZATCA | E-10 ZATCA phase-2 XML, signing, clearance and reporting |
| Documents | Reports reviewed in the browser | E-11 PDF viewer tools: append/delete pages, rotate, annotate, header/footer |
| Customers | Clients follow their projects | E-12 Customer portal (read-only status, report download, approvals) |
| Identity | Enterprise sign-in | E-13 OIDC/SAML single sign-on |

## Later (4-9 months) - scale
| Theme | Outcome | Epics |
|---|---|---|
| Platform | Many sites and users on one installation | E-14 PostgreSQL + API service, E-15 object storage with antivirus, E-16 multi-tenancy with row-level security |
| Experience | Field crews work offline | E-17 Mobile-first field app (PWA) with offline queue, E-18 Arabic UI (RTL) |
| Intelligence | Management sees trends early | E-19 Forecasting (cash, workload), E-20 Instrument drift alerts from ingested data |
| Ecosystem | Connects to the rest of the business | E-21 Accounting/ERP connector, E-22 Public API with API keys and webhooks |

## Principles
1. Security and data integrity before features.
2. Finish a workflow end to end before starting a new one.
3. Every epic has measurable acceptance criteria (see BACKLOG.md).
4. Prefer configuration over code for lab-specific differences (lookups, templates, abbreviations).
