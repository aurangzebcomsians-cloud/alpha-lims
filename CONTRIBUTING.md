# Contributing to Alpha

## Set up
```bash
node -v          # 24 or newer
npm ci
npm run seed     # demo data (user demo / Alpha@2026)
npm start        # http://localhost:4300
```
**Never** run `seed.js --reset` against a database you care about, and always point throwaway work at a temp folder: `ALPHA_DATA=$(mktemp -d) node server/seed.js`.

## Before you push
```bash
npm run check    # syntax of every server and browser file
npm test         # all suites on a throwaway database (~70 s)
```
CI runs the same on every push and pull request, plus a dependency audit and a container smoke test.

## How the code is organised
| Where | What |
|---|---|
| `server/db.js` | base schema, `q` (sync SQL helper), `tx` (re-entrant transactions), `number()` document numbering, settings, audit |
| `server/schema/*.js` | **additive, idempotent** schema changes, one file per area; loaded at start-up |
| `server/domain*.js` | business rules (workflows, approvals, calculations) |
| `server/routes*.js`, `x-*.js` | HTTP routes (`x-*` are the newer, per-area modules) |
| `server/security.js` | sign-in, MFA, policy, headers, Security centre API |
| `server/print.js` | server-rendered printable documents |
| `server/seed*.js` | demo data; `seed4*.js` are idempotent area seeds (never `process.exit`) |
| `public/js/pages/*.js` | one module per screen group; `form.js`, `grid.js`, `ui.js`, `util.js` are the shared kit |
| `test/` | black-box API suites (`e2e-*.js`), runner `run-all.js` |

## Rules we follow
1. **Additive changes only** to the database and API: new columns via `server/schema/`, no renames or removals without a migration plan and a MAJOR version.
2. **Every state change writes the audit trail** and checks the caller's role (`need(user, 'cap')`).
3. **Validate on the server.** The browser is convenience, never protection.
4. **No inline scripts** (the Content-Security-Policy forbids them). Keep user data out of URLs. Escape everything printed in server HTML.
5. **Demo data** for new fields goes in a `seed4*.js` file, fills only empty values and leaves a realistic share incomplete.
6. **Tests:** every new endpoint or rule gets a check in `test/`. A bug fix starts with a failing test.
7. Small, reviewable pull requests; update `CHANGELOG.md`.

## Definition of done
Works on desktop and phone width, printable where the video/spec shows a printout, role-checked, audited, tested, documented in the guide if user-visible, no new warnings in `npm run check`, CI green.

## Reporting a security issue
Do not open a public issue. Contact the system owner privately (see `SECURITY.md`).
