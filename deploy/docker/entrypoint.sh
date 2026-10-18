#!/bin/sh
# First start: either load the demo data (ALPHA_SEED_DEMO=1) or create the first administrator.
set -e
cd /app
if [ ! -f "$ALPHA_DATA/alpha.db" ]; then
  if [ "$ALPHA_SEED_DEMO" = "1" ]; then
    echo "First start: loading demo data"; node server/seed.js
  elif [ -n "$ALPHA_ADMIN_PASSWORD" ]; then
    echo "First start: creating the administrator"; node server/create-admin.js
  else
    echo "First start: set ALPHA_SEED_DEMO=1 (demo) or ALPHA_ADMIN_PASSWORD (empty system) in .env" >&2; exit 1
  fi
fi
for f in server/seed4*.js; do [ "$ALPHA_SEED_DEMO" = "1" ] && node "$f" || true; done
exec "$@"
