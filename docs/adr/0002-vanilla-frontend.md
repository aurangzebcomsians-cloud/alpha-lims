# ADR-2: Vanilla ES-module front end without a build step
**Status:** accepted - 2026-10-18
**Context:** many data-heavy screens (tables, forms, tabs) with the same behaviour; fast iteration; no front-end build tooling to maintain.
**Decision:** plain ES modules, a hash router, and a shared kit (`h()`, `form()`, `grid()`, `modal()`); strict CSP without inline scripts; CSS variables for themes.
**Consequences:** + edits show on refresh, zero build chain, small bundle, easy security review. - no type checking, manual state management, fewer ready-made components. **Exit:** roadmap phase 3 may adopt React + TypeScript module by module behind the same API.
