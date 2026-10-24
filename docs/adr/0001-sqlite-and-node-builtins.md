# ADR-1: Node.js built-ins and SQLite as the system of record
**Status:** accepted (revisit at roadmap phase 1) - 2026-10-18
**Context:** a single laboratory, small team, need to run on a laptop, a server or a container with no external services.
**Decision:** Node 24 with `node:sqlite` (WAL), Express 5, no ORM, a small synchronous SQL helper. One database file plus an uploads folder.
**Consequences:** + trivial install and backup, very fast reads, transactions and foreign keys; + few dependencies (small attack surface). - single node, no horizontal scaling, writes serialised, manual SQL. **Exit:** roadmap E-14 moves to PostgreSQL behind the same domain interface.
