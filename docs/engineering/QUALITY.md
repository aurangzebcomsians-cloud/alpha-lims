# Quality strategy

## Test pyramid
| Layer | Tooling | Where | Count |
|---|---|---|---|
| Static | `npm run check` (syntax of every server/browser file) | `scripts/check-syntax.js` | 95+ files |
| API / business rules | black-box suites over HTTP on a throwaway database | `test/e2e*.js`, runner `test/run-all.js` | ~1,030 checks, 11 suites, ~70 s |
| UI smoke | headless-Chrome crawl of every route and key flows with console/CSP/HTTP error capture | `docs/guide/tools/crawl.js` | ~150 routes |
| Performance | latency percentiles per endpoint | `npm run perf` | 16 endpoints |
| Security | dedicated suite (lockout, MFA, policy, headers) + external penetration test (planned) | `test/e2e-sec.js` | 45 checks |

## Rules
- A bug fix begins with a failing test. New endpoints and rules ship with tests.
- Suites must leave the database as they found it where later suites depend on it (see `e2e-sec.js` cleanup).
- Never run tests against live data: `npm test` always uses a temp folder.

## Definition of done
Role-checked, audited, validated server-side, tested, printable where applicable, responsive, documented (guide/CHANGELOG), CI green, no secrets.

## Release checklist
1. `npm run check && npm test` green; `npm run perf` under budget.
2. Update `CHANGELOG.md` and `package.json` version.
3. Back up (`npm run backup`), deploy to staging, run the crawl, smoke-test sign-in with MFA and one full job (quote → payment).
4. Deploy to production, watch `/api/health/ready` and logs for 30 minutes.
5. Tag the release; rebuild the guide PDF if screens changed (`python3 docs/guide/build.py`).

## Defect handling
Severity 1 (data loss, security, cannot sign in): same day. Severity 2 (a workflow blocked): within the week. Severity 3 (cosmetic): backlog. Every Sev 1-2 gets a post-mortem note in `docs/engineering/postmortems/`.
