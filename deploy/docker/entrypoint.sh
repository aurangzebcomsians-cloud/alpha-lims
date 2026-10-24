#!/bin/sh
# First start is handled by the server itself: with ALPHA_SEED_DEMO=1 it loads the demo data in the background
# after the port is open (so slow hosts pass their health checks); with ALPHA_ADMIN_PASSWORD it creates the first
# administrator. This script only runs the idempotent upgrade seeds (seed4*) when data already exists.
set -e
cd /app
USERS=$(node -e "try{const{q}=require('./server/db');console.log(q.get('SELECT COUNT(*) c FROM users').c)}catch(e){console.log(0)}" 2>/dev/null || echo 0)
if [ "${USERS:-0}" = "0" ] && [ "$ALPHA_SEED_DEMO" != "1" ] && [ -z "$ALPHA_ADMIN_PASSWORD" ] && [ -z "$RENDER" ]; then
  echo "First start: set ALPHA_SEED_DEMO=1 (demo) or ALPHA_ADMIN_PASSWORD (empty system) in .env" >&2; exit 1
fi
if [ "${USERS:-0}" != "0" ] && [ "$ALPHA_SEED_DEMO" = "1" ]; then
  for f in server/seed4*.js; do node "$f" || true; done
fi
exec "$@"
