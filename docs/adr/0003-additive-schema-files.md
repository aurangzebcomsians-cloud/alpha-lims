# ADR-3: Additive, idempotent schema files
**Status:** accepted - 2026-10-18
**Context:** several areas evolve in parallel; the same code must start on a fresh database and on an existing production one.
**Decision:** base tables in `db.js`; every later change in `server/schema/<area>.js` using `CREATE TABLE IF NOT EXISTS` and `addCol`; no renames or drops. Demo data via idempotent `seed4*.js` guarded by settings flags.
**Consequences:** + safe upgrades, easy rollbacks of code, parallel work. - no down-migrations, column sprawl; a formal migration tool is part of the PostgreSQL move.
