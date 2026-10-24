# Alpha LIMS - Product Requirements Document
Version 2.0 - 2026-10-19 - Owner: system owner

## 1. Vision
One system for a geophysical and materials-testing laboratory that follows every job from the first customer enquiry to cash collected, and ties every field survey and lab result to the calibrated instrument, the qualified person and the approved report that produced it.

## 2. Problem
Laboratories run quotations, orders, field work, samples, instruments, reports and invoices across spreadsheets, e-mail and disconnected tools. Consequences: lost quantities, unapproved or late reports, instruments used out of calibration, invoices that do not match work done, no audit trail for accreditation (ISO/IEC 17025), and no visibility of what is outstanding.

## 3. Users and jobs to be done
| Persona | Main jobs |
|---|---|
| Sales engineer | log inquiries, quote quickly and correctly, confirm with the customer, avoid over-registering work |
| Field crew / engineer | see assigned activities, record actual work and quantities, attach data, raise field reports |
| Lab analyst | register samples, follow custody, enter results against limits, flag non-conformances |
| Checker / manager | review and approve quotations, confirmations, reports and deliveries with a clear queue |
| Finance | turn completed work into a bill of quantity, approve it, issue tax invoices, record payments, chase receivables |
| Quality manager | calibration and maintenance control, non-conformances, audit trail, document control |
| Administrator | users, roles, security policy, masters, backups |
| Customer (future) | portal to follow projects and download approved reports |

## 4. Scope
**In scope (built):** customers, contacts, projects (8 tabs); inquiries; quotations (7 tabs, revisions, approval, print); confirmations with contract review; orders and activities with quantity guard, scheduling and crew calendar; field reports, drilling, design parameters; reports with check/approve, QR verification and binder; deliveries with receipts; bills of quantity, tax invoices (bilingual, QR), payments, receivables; lab samples, tests, custody, results review, concrete and field tests, disposal, non-conformances; equipment, calibration, maintenance, instrument ingest and field data library; vehicles and fuel; 14 dashboards; 34 reports; roles, permissions, audit, security centre; file manager; backups.
**Out of scope for now:** customer portal, native mobile app, offline mode, ZATCA XML clearance, e-mail sending from the server, accounting-system integration (ERP), multi-company hosting.

## 5. Functional requirements (status)
Legend: ✔ built and tested, ◐ partial, ☐ planned.
| ID | Requirement | Status |
|---|---|---|
| F-01 | Customers, contacts, projects with tabs, national address, tax identity, parties, project states and journey | ✔ |
| F-02 | Quotations with lines, groups, revisions, copy, approval cycle, printable proposal | ✔ |
| F-03 | Confirmations (from quote or direct) with second-person contract review; work limited to confirmed services and quantities | ✔ |
| F-04 | Orders, activities, schedule/perform dates, instrument assignment with calibration and double-booking guard | ✔ |
| F-05 | Reports (attach or write), check/approve/decline, stamp and QR, binder download | ✔ |
| F-06 | PDF editing inside the viewer (append/delete pages, rotate, annotate), Word add-in | ☐ |
| F-07 | Deliveries with receipt PDF, signed copy, send log | ✔ |
| F-08 | Bill of quantity, finance approval, tax invoice with QR, payments, receivables ageing, retention/advance | ✔ |
| F-09 | ZATCA phase-2 XML signing and clearance | ☐ |
| F-10 | Lab samples, tests with limits, custody, review, disposal, NCR | ✔ |
| F-11 | Equipment, calibration/maintenance schedules and reminders, label with QR, impact analysis | ✔ |
| F-12 | Instrument ingest API, datasets with QC | ✔ |
| F-13 | Dashboards with period strip, cross-filters, export | ✔ |
| F-14 | Report centre (34 reports), saved settings/snapshots, print/Excel/CSV | ✔ |
| F-15 | Roles, permissions, audit trail, MFA, security profiles | ✔ |
| F-16 | E-mail and WhatsApp sending from the system (currently opens the user's client and logs it) | ◐ |
| F-17 | Customer portal | ☐ |
| F-18 | Arabic user interface (RTL) | ☐ |

## 6. Non-functional requirements
| Area | Target |
|---|---|
| Performance | p95 < 300 ms for list/dashboard APIs at 50 concurrent users on the reference seed (today worst p95 ≈ 70 ms); page interactive < 2 s on broadband |
| Availability | single-node today: 99.5%; roadmap target 99.9% with managed Postgres and two API instances |
| Security | see SECURITY.md; OWASP ASVS L2 target; MFA mandatory for privileged roles in production |
| Data | RPO 24 h (daily encrypted backup), RTO 4 h; restore tested quarterly |
| Compatibility | latest Chrome, Edge, Safari, Firefox; responsive from 360 px |
| Accessibility | keyboard operable, visible focus, labelled controls; WCAG 2.1 AA target |
| Localisation | English UI, Arabic data fields and bilingual prints; Arabic UI planned |
| Auditability | every create/update/delete/approval/login recorded with user, time and address |
| Maintainability | additive schema, test suites for every area, CI on every change |

## 7. Success metrics
- Quotation turnaround (request to approved quote) < 2 working days.
- Report turnaround (field work done to approved report) < 5 working days; share of reports declined < 10%.
- Instruments used out of calibration: 0; overdue calibrations: 0.
- Work performed but not invoiced for more than 30 days: < 5% of value.
- Days sales outstanding trending down; receivables over 90 days < 10%.
- Time to register a sample < 2 minutes.

## 8. Risks and assumptions
| Risk | Mitigation |
|---|---|
| Single-node SQLite limits scale and availability | Phase-1 migration to PostgreSQL (roadmap); backups and tested restore meanwhile |
| Custom authentication carries risk | MFA, lockouts, strict profile now; managed identity provider in phase 2 |
| Specification is derived from training videos, not a signed requirements document | validate each module with lab staff in a pilot; keep backlog grooming monthly |
| Regulatory change (ZATCA, PDPL) | planned compliance epics; keep tax logic isolated |
| Key-person dependency | documentation, ADRs, CI, one-command setup |

## 9. Release criteria (go-live)
Strict profile on, MFA enrolled for privileged users, demo accounts removed, HTTPS, scheduled encrypted backups with a tested restore, penetration test passed, pilot with real data signed off by the lab manager.
