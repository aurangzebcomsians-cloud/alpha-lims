# ADR-4: Server code split into per-area modules (`x-*.js`)
**Status:** accepted - 2026-10-18
**Decision:** new capabilities live in `server/x-<area>.js` (routes) with rules in `domain*.js`; each area owns its schema, seed and test file. Newer routes are mounted before older ones so they may supersede them without editing legacy code.
**Consequences:** + parallel development, clear ownership, small diffs. - route overriding order matters; `domain.js` is still large (backlog T-01).
