#!/bin/zsh
# Starts Alpha (used by the launchd service). Seeds the sample data on first run.
cd "$(dirname "$0")/.." || exit 1
export PORT="${PORT:-4300}"
[ -f data/alpha.db ] || /usr/local/bin/node server/seed.js
/usr/local/bin/node server/seed2.js
/usr/local/bin/node server/seed2b.js
/usr/local/bin/node server/seed3.js
for f in server/seed4*.js(N); do /usr/local/bin/node $f; done
exec /usr/local/bin/node server/index.js
