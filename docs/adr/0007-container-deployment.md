# ADR-7: Container deployment behind Caddy
**Status:** accepted - 2026-10-18
**Decision:** a non-root, read-only container for the app, a daily encrypted backup container, and Caddy for automatic HTTPS; one-command server setup (`deploy/push-to-server.sh`); Render blueprint for free demos.
**Consequences:** + reproducible, minimal exposure (80/443 only). - Docker path not yet exercised in CI until the first push (workflow included); demo hosting on free tiers sleeps and resets data.
